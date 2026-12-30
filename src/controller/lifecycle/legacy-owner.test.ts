import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type LifecycleBench,
  makeLifecycleBench,
  setBenchOwner,
} from "../../testing/lifecycle-bench";
import { configLabel, workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { ownIdentity } from "../store/controller-identity";
import { readOwnership } from "../store/ownership-record";
import { connectLifecycle } from "./host-events";
import { claimLegacyWorkspace } from "./legacy-owner";
import { ownerPlace } from "./owner-place";
import { stopWorkspace } from "./stop";

let bench: LifecycleBench | undefined;
let extraDirectory: string | undefined;

afterEach(async () => {
  if (bench !== undefined) {
    await bench.stop();
    bench = undefined;
  }
  if (extraDirectory !== undefined) {
    await rm(extraDirectory, { recursive: true, force: true });
    extraDirectory = undefined;
  }
});

function containerLabels(
  current: LifecycleBench,
  workspaceId: string,
  workspaceName: string,
): Record<string, string> {
  const stored = current.deps.projects.get(current.projectId);
  if (!stored.found) {
    throw new Error("the bench has no project");
  }
  const configured = configLabel({
    workspaceId,
    workspaceName,
    branch: "main",
    baseCommit: "0".repeat(40),
    harness: "claude",
    projectId: current.projectId,
    projectName: stored.item.name,
    source: stored.item.source,
    role: "independent",
  });
  if (configured.kind !== "success") {
    throw new Error(`the container labels are invalid: ${configured.message}`);
  }
  return {
    ...workspaceLabels({
      workspaceId,
      projectId: current.projectId,
      role: "workspace",
    }),
    ...configured.value,
  };
}

function managedContainer(
  current: LifecycleBench,
  workspaceId: string,
  workspaceName: string,
): ContainerData {
  const labels = containerLabels(current, workspaceId, workspaceName);
  const names = workspaceNames(workspaceId);
  return {
    id: `container-${workspaceId}`,
    name: names.main,
    labels,
    running: true,
    image: "w1",
    state: "running",
    mounts: [{ volume: names.ownerVolume, target: "/manamurl/owner" }],
    addresses: [],
    raw: {
      State: { Running: true, ExitCode: 0, OOMKilled: false },
      Config: { Image: "w1", Labels: labels },
      NetworkSettings: { Networks: {} },
    },
  };
}

async function seedContainer(
  current: LifecycleBench,
  workspaceId: string,
  labels: Record<string, string>,
): Promise<void> {
  const name = workspaceNames(workspaceId).main;
  const args = ["create", "--name", name];
  for (const [key, value] of Object.entries(labels)) {
    args.push("--label", `${key}=${value}`);
  }
  args.push("--volume", `${workspaceNames(workspaceId).ownerVolume}:/manamurl/owner`);
  args.push("w1");
  const created = await current.engine.change(args);
  if (created.kind !== "success") {
    throw new Error(`the container was not created: ${created.message}`);
  }
  const started = await current.engine.change(["start", name]);
  if (started.kind !== "success") {
    throw new Error(`the container was not started: ${started.message}`);
  }
}

async function ownershipOf(
  current: LifecycleBench,
  workspaceId: string,
): Promise<Awaited<ReturnType<typeof readOwnership>>> {
  const place = ownerPlace(current.deps, workspaceId);
  if (place.kind !== "success") {
    throw new Error(`the owner place is not known: ${place.message}`);
  }
  return await readOwnership(place.value);
}

test("STO-40: a record that the controller made gives the ownership", async () => {
  const current = await makeLifecycleBench();
  bench = current;
  const workspaceId = await current.addWorkspace({
    agentStartMark: "asked",
    state: "stopped",
    lifecycle: {
      taskPrompt: "Task",
      attempt: 1,
      adopted: false,
      made: true,
      promptTyped: false,
    },
  });
  await setBenchOwner(current, workspaceId, "absent");
  const lifecycle = connectLifecycle(current.deps);
  await lifecycle.reconcile(current.hostId, []);
  await lifecycle.settled();
  lifecycle.stop();
  const ownership = await ownershipOf(current, workspaceId);
  expect(ownership.kind).toBe("success");
  if (ownership.kind !== "success") {
    throw new Error(ownership.message);
  }
  expect(ownership.value.found).toBe(true);
  if (!ownership.value.found) {
    throw new Error("the ownership record is absent");
  }
  expect(ownership.value.item.controllerId).toBe(ownIdentity(current.deps.store).controllerId);
  expect(ownership.value.item.revision).toBe(1);
});

test("STO-40: an adopted record gives no ownership", async () => {
  extraDirectory = await mkdtemp(join(tmpdir(), "manamurl-legacy-owner-"));
  const directory = extraDirectory;
  const first = await makeLifecycleBench({ directory });
  bench = first;
  const workspaceId = "adopt001";
  const container = managedContainer(first, workspaceId, "adopted-one");
  const lifecycle = connectLifecycle(first.deps);
  await lifecycle.reconcile(first.hostId, [container]);
  await lifecycle.settled();
  expect(first.read(workspaceId).lifecycle?.adopted).toBe(true);
  expect(first.read(workspaceId).lifecycle?.made).toBeUndefined();
  await lifecycle.reconcile(first.hostId, [container]);
  await lifecycle.settled();
  await lifecycle.reconcile(first.hostId, [container]);
  await lifecycle.settled();
  lifecycle.stop();
  await first.stop();
  bench = undefined;
  const second = await makeLifecycleBench({ directory });
  bench = second;
  const ownership = await ownershipOf(second, workspaceId);
  expect(ownership.kind).toBe("success");
  if (ownership.kind !== "success") {
    throw new Error(ownership.message);
  }
  expect(ownership.value.found).toBe(false);
});

test("STO-40: a read without an answer gives no ownership", async () => {
  const current = await makeLifecycleBench();
  bench = current;
  const workspaceId = await current.addWorkspace({
    agentStartMark: "asked",
    state: "stopped",
    lifecycle: {
      taskPrompt: "Task",
      attempt: 1,
      adopted: false,
      made: true,
      promptTyped: false,
    },
  });
  await setBenchOwner(current, workspaceId, "no_answer");
  const claimed = await claimLegacyWorkspace(current.deps, workspaceId);
  expect(claimed.kind).toBe("unknown");
  expect(current.engine.calls().some((call) => call.join(" ").includes("flock 9"))).toBe(false);
});

test("STO-40 DAT-24: a container with labels made by hand is not controlled", async () => {
  const current = await makeLifecycleBench();
  bench = current;
  const workspaceId = "handmade1";
  const workspaceName = "hand-made";
  const container = managedContainer(current, workspaceId, workspaceName);
  await seedContainer(current, workspaceId, container.labels);
  const lifecycle = connectLifecycle(current.deps);
  await lifecycle.reconcile(current.hostId, [container]);
  await lifecycle.settled();
  lifecycle.stop();
  expect(current.read(workspaceId).lifecycle?.adopted).toBe(true);
  const stopped = await stopWorkspace(current.deps, workspaceId);
  expect(stopped.kind).toBe("failure");
  if (stopped.kind !== "failure") {
    throw new Error("the stop did not fail");
  }
  expect(stopped.reason).toBe("adopted");
  const inspected = await current.engine.inspect("container", workspaceNames(workspaceId).main);
  expect(inspected.kind).toBe("success");
  if (inspected.kind !== "success") {
    throw new Error(inspected.message);
  }
  expect(inspected.value.found).toBe(true);
  if (!inspected.value.found) {
    throw new Error("the container is absent");
  }
  const raw = inspected.value.item;
  const state = typeof raw === "object" && raw !== null && "State" in raw ? raw.State : undefined;
  const running =
    typeof state === "object" && state !== null && "Running" in state ? state.Running : undefined;
  expect(running).toBe(true);
});

test("DAT-24: a claim needs more than a label", async () => {
  const current = await makeLifecycleBench();
  bench = current;
  const workspaceId = await current.addWorkspace({
    agentStartMark: "asked",
    state: "stopped",
    lifecycle: {
      taskPrompt: "Task",
      attempt: 1,
      adopted: false,
      promptTyped: false,
    },
  });
  await setBenchOwner(current, workspaceId, "absent");
  const claimed = await claimLegacyWorkspace(current.deps, workspaceId);
  expect(claimed.kind).toBe("success");
  if (claimed.kind !== "success") {
    throw new Error(claimed.message);
  }
  expect(claimed.value.claimed).toBe(false);
  const stopped = await stopWorkspace(current.deps, workspaceId);
  expect(stopped.kind).toBe("failure");
  if (stopped.kind !== "failure") {
    throw new Error("the stop did not fail");
  }
  expect(stopped.reason).toBe("no_record");
});
