import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { success } from "../../shared/outcome";
import { projectKind, workspaceKind } from "../../shared/records/projects";
import { makeLifecycleBench, setBenchOwner } from "../../testing/lifecycle-bench";
import { configLabel, type DiscoveryData } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { adoptWorkspaces } from "../lifecycle/adoption";
import { connectLifecycle } from "../lifecycle/host-events";
import { ownerPlace } from "../lifecycle/owner-place";
import { ownIdentity } from "./controller-identity";
import { readOwnership } from "./ownership-record";
import { publicationAfterRecovery } from "./recovery";
import { type TakeoverCommand, takeOver } from "./takeover";

function operationId(index: number): string {
  return index.toString(16).padStart(32, "0");
}

function takeoverCommand(
  workspaceId: string,
  index: number,
  expected: TakeoverCommand["expected"],
): TakeoverCommand {
  return { operationId: operationId(index), workspaceId, by: "person", expected };
}

function discovery(change: Partial<DiscoveryData> = {}): DiscoveryData {
  return {
    workspaceId: "wsrec001",
    workspaceName: "recovered-one",
    branch: "main",
    baseCommit: "a".repeat(40),
    harness: "claude",
    projectId: "projrec1",
    projectName: "Project Recovered",
    source: "/srv/repo",
    values: {
      mainBranch: "main",
      publication: "ask",
      networkMode: "public",
      allow: [],
      ports: [],
      pids: 4096,
      nested: false,
    },
    ...change,
  };
}

function labelsOf(data: DiscoveryData): Record<string, string> {
  const config = configLabel(data);
  if (config.kind !== "success") {
    throw new Error(`configLabel failed: ${config.message}`);
  }
  return {
    ...config.value,
    "manamurl.managed": "1",
    "manamurl.workspace": data.workspaceId,
    "manamurl.role": "workspace",
  };
}

function containerOf(data: DiscoveryData, labels: Record<string, string>): ContainerData {
  const image = "workspace-image:1";
  return {
    id: "1".repeat(64),
    name: workspaceNames(data.workspaceId).main,
    labels,
    running: true,
    image,
    state: "running",
    mounts: [],
    addresses: [],
    raw: {
      Config: { Image: image, Labels: labels },
      State: { Running: true, OOMKilled: false },
    },
  };
}

async function createMainContainer(
  bench: Awaited<ReturnType<typeof makeLifecycleBench>>,
  workspaceId: string,
  labels: Record<string, string>,
): Promise<void> {
  const name = workspaceNames(workspaceId).main;
  const args = ["create", "--name", name];
  for (const [key, value] of Object.entries(labels)) {
    args.push("--label", `${key}=${value}`);
  }
  args.push("w1");
  const created = await bench.engine.change(args);
  if (created.kind !== "success") {
    throw new Error(created.message);
  }
  const started = await bench.engine.change(["start", name]);
  if (started.kind !== "success") {
    throw new Error(started.message);
  }
}

const EARLIER = { controllerId: "b".repeat(32), controllerName: "earlier controller" };

// This test makes a git mirror and starts supervisor processes, so it takes more than 1 s.
test("STO-39: the records come back from the host", async () => {
  const first = await makeLifecycleBench();
  const second = await makeLifecycleBench();
  try {
    const workspaceId = await first.addWorkspace({
      name: "carried-over",
      branch: "manamurl/carried-over",
      role: "task",
    });
    const firstWorkspace = first.read(workspaceId);
    const storedProject = first.deps.store.get(projectKind, [firstWorkspace.projectId]);
    if (!storedProject.found) {
      throw new Error("the first bench has no project record");
    }
    const firstProject = storedProject.item;

    const deleted = await second.deps.store.transact<"not_deleted">((tx) => {
      tx.delete({ kind: "project", parts: [firstProject.id] });
      return success(true);
    });
    expect(deleted.kind).toBe("success");

    const harness =
      typeof firstWorkspace.startSettings.harness === "string"
        ? firstWorkspace.startSettings.harness
        : "claude";
    const mainBranch =
      typeof firstProject.settings.mainBranch === "string"
        ? firstProject.settings.mainBranch
        : "main";
    const data: DiscoveryData = {
      workspaceId,
      workspaceName: firstWorkspace.name,
      branch: firstWorkspace.branch,
      baseCommit: firstWorkspace.baseCommit,
      harness,
      projectId: firstProject.id,
      projectName: firstProject.name,
      source: firstProject.source,
      role: firstWorkspace.role,
      values: {
        mainBranch,
        publication: "ask",
        networkMode: "public",
        allow: [],
        ports: [],
        pids: 4096,
        nested: false,
      },
    };
    const labels = labelsOf(data);
    await createMainContainer(second, workspaceId, labels);
    await adoptWorkspaces(second.deps, second.hostId, [containerOf(data, labels)]);
    expect(second.deps.store.get(workspaceKind, [workspaceId]).found).toBe(true);
    second.engine.seedVolume(workspaceNames(workspaceId).ownerVolume, {});
    await setBenchOwner(second, workspaceId, EARLIER);
    const taken = await takeOver(
      second.deps,
      takeoverCommand(workspaceId, 1, { controllerId: EARLIER.controllerId, revision: 1 }),
    );
    if (taken.kind !== "success") {
      throw new Error(taken.message);
    }

    const recoveredWorkspace = second.read(workspaceId);
    expect(recoveredWorkspace.name).toBe(firstWorkspace.name);
    expect(recoveredWorkspace.branch).toBe(firstWorkspace.branch);
    expect(recoveredWorkspace.baseCommit).toBe(firstWorkspace.baseCommit);
    expect(recoveredWorkspace.startSettings.harness).toBe(firstWorkspace.startSettings.harness);
    expect(recoveredWorkspace.role).toBe(firstWorkspace.role);

    const recoveredProject = second.deps.store.get(projectKind, [firstProject.id]);
    expect(recoveredProject.found).toBe(true);
    if (recoveredProject.found) {
      expect(recoveredProject.item.source).toBe(firstProject.source);
      expect(recoveredProject.item.settings.mainBranch).toBe(firstProject.settings.mainBranch);
    }
  } finally {
    await first.stop();
    await second.stop();
  }
});

test("STO-54: the publication setting after a recovery", () => {
  expect(publicationAfterRecovery("allow")).toBe("ask");
  expect(publicationAfterRecovery("ask")).toBe("ask");
  expect(publicationAfterRecovery("deny")).toBe("deny");
  expect(publicationAfterRecovery(undefined)).toBe("ask");
  expect(publicationAfterRecovery("x")).toBe("ask");
});

test("STO-41: an adoption changes no ownership", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const data = discovery({ workspaceId: "wsown001", projectId: bench.projectId });
    const labels = labelsOf(data);
    const workspaceId = data.workspaceId;
    await setBenchOwner(bench, workspaceId, EARLIER);
    const ownerPath = join(bench.directory, "owner", workspaceId, "owner.json");
    const before = readFileSync(ownerPath);

    await lifecycle.reconcile(bench.hostId, [containerOf(data, labels)]);
    await lifecycle.settled();
    await lifecycle.reconcile(bench.hostId, [containerOf(data, labels)]);
    await lifecycle.settled();

    expect(bench.deps.store.get(workspaceKind, [workspaceId]).found).toBe(true);
    expect(readFileSync(ownerPath).equals(before)).toBe(true);
    expect(await bench.received()).toEqual([]);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("STO-39: an origin without an answer keeps the workspace", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const projectId = "projorig1";
    const workspaceId = "wsorig01";
    const data = discovery({
      workspaceId,
      workspaceName: "originless",
      projectId,
      projectName: "Project Origin",
      source: join(bench.directory, "absent-origin"),
    });
    const labels = labelsOf(data);
    await createMainContainer(bench, workspaceId, labels);
    await lifecycle.reconcile(bench.hostId, [containerOf(data, labels)]);
    await lifecycle.settled();
    expect(bench.deps.store.get(workspaceKind, [workspaceId]).found).toBe(true);
    bench.engine.seedVolume(workspaceNames(workspaceId).ownerVolume, {});
    await setBenchOwner(bench, workspaceId, EARLIER);

    const taken = await takeOver(
      bench.deps,
      takeoverCommand(workspaceId, 1, { controllerId: EARLIER.controllerId, revision: 1 }),
    );
    if (taken.kind !== "success") {
      throw new Error(taken.message);
    }
    const place = ownerPlace(bench.deps, workspaceId);
    if (place.kind !== "success") {
      throw new Error(place.message);
    }
    const owner = await readOwnership(place.value);
    expect(owner.kind).toBe("success");
    if (owner.kind === "success" && owner.value.found) {
      expect(owner.value.item.controllerId).toBe(ownIdentity(bench.deps.store).controllerId);
    } else {
      throw new Error("the ownership record is absent after the takeover");
    }
    expect(bench.deps.problems.present().map((problem) => problem.key)).toContain(
      `project:${projectId}`,
    );
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});
