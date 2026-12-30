import { expect, test } from "bun:test";
import { known, notKnown } from "../../shared/known";
import { success } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import {
  type LifecycleBench,
  makeLifecycleBench,
  setBenchOwner,
} from "../../testing/lifecycle-bench";
import { configLabel, type DiscoveryData, workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { connectLifecycle } from "./host-events";
import { ownerReadingsOf, readWorkspaceViews } from "./workspace-view";

const SECOND_OWNER = {
  controllerId: "b".repeat(32),
  controllerName: "the second controller",
};

function managedContainer(
  bench: LifecycleBench,
  workspaceId: string,
  workspaceName: string,
): ContainerData {
  const stored = bench.deps.projects.get(bench.projectId);
  if (!stored.found) {
    throw new Error("the bench has no project");
  }
  const data: DiscoveryData = {
    workspaceId,
    workspaceName,
    branch: "main",
    baseCommit: "0".repeat(40),
    harness: "claude",
    projectId: bench.projectId,
    projectName: stored.item.name,
    source: stored.item.source,
    role: "independent",
  };
  const configured = configLabel(data);
  if (configured.kind !== "success") {
    throw new Error(`the container labels are invalid: ${configured.message}`);
  }
  const labels = {
    ...workspaceLabels({ workspaceId, projectId: bench.projectId, role: "workspace" }),
    ...configured.value,
  };
  const names = workspaceNames(workspaceId);
  return {
    id: `container-${workspaceId}`,
    name: names.main,
    labels,
    running: true,
    image: "workspace-image:1",
    state: "running",
    mounts: [{ volume: names.ownerVolume, target: "/manamurl/owner" }],
    addresses: [],
    raw: {
      State: { Running: true, ExitCode: 0, OOMKilled: false },
      Config: { Image: "workspace-image:1", Labels: labels },
      NetworkSettings: { Networks: {} },
    },
  };
}

async function adoptWithOwner(
  bench: LifecycleBench,
  workspaceId: string,
  workspaceName: string,
  owner: { controllerId: string; controllerName: string },
): Promise<{ lifecycle: ReturnType<typeof connectLifecycle>; container: ContainerData }> {
  bench.engine.seedVolume(workspaceNames(workspaceId).ownerVolume, {});
  await setBenchOwner(bench, workspaceId, owner);
  const container = managedContainer(bench, workspaceId, workspaceName);
  const lifecycle = connectLifecycle(bench.deps);
  await lifecycle.reconcile(bench.hostId, [container]);
  await lifecycle.settled();
  return { lifecycle, container };
}

test("LFC-7 ENG-23: a list that is not known gives unreachable", async () => {
  const bench = await makeLifecycleBench({ workspaces: 2 });
  try {
    const lists = new Map([
      [bench.hostId, { containers: notKnown("time limit"), lastAnswerAt: 9000 }],
    ]);
    const views = readWorkspaceViews(bench.deps, lists, ownerReadingsOf(bench.deps));
    expect(views).toHaveLength(2);
    expect(views.every((view) => view.shown.state === "unreachable")).toBe(true);
    expect(views.some((view) => view.shown.state === "stopped")).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("ENG-21: a list that is not known changes no stored state", async () => {
  const bench = await makeLifecycleBench({ workspaces: 2 });
  try {
    const before = bench.deps.store
      .list(workspaceKind)
      .map((record) => structuredClone(record.value));
    const lists = new Map([
      [bench.hostId, { containers: notKnown("time limit"), lastAnswerAt: 9000 }],
    ]);
    readWorkspaceViews(bench.deps, lists, ownerReadingsOf(bench.deps));
    const after = bench.deps.store
      .list(workspaceKind)
      .map((record) => structuredClone(record.value));
    expect(after).toEqual(before);
  } finally {
    await bench.stop();
  }
});

test("STO-34: a workspace of a different owner has its name, host and owner", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = "wsown001";
    const name = "adopted-two";
    const { lifecycle, container } = await adoptWithOwner(bench, workspaceId, name, SECOND_OWNER);
    try {
      const at = bench.clock.now();
      const views = readWorkspaceViews(
        bench.deps,
        new Map([[bench.hostId, { containers: known([container], at), lastAnswerAt: at }]]),
        ownerReadingsOf(bench.deps),
      );
      const view = views.find((entry) => entry.workspaceId === workspaceId);
      expect(view).toBeDefined();
      expect(view?.name).toBe(name);
      expect(view?.hostId).toBe(bench.hostId);
      expect(view?.owner).toEqual(success(SECOND_OWNER));
      expect(view?.own).toBe(false);
    } finally {
      lifecycle.stop();
    }
  } finally {
    await bench.stop();
  }
});

test("STO-34: an owner that is not known is shown as not known", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({
      lifecycle: {
        taskPrompt: "Test task",
        attempt: 1,
        adopted: true,
        promptTyped: false,
      },
    });
    await setBenchOwner(bench, workspaceId, "no_answer");
    const owners = ownerReadingsOf(bench.deps);
    await owners.read(bench.deps, workspaceId);
    const views = readWorkspaceViews(bench.deps, new Map(), owners);
    const view = views.find((entry) => entry.workspaceId === workspaceId);
    expect(view).toBeDefined();
    expect(view?.owner.kind).toBe("unknown");
    if (view?.owner.kind === "unknown") {
      expect(view.owner.cause.length).toBeGreaterThan(0);
      expect(view.owner.message.length).toBeGreaterThan(0);
    }
    expect(view?.own).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("STO-34: no ownership record is a fact", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({
      lifecycle: {
        taskPrompt: "Test task",
        attempt: 1,
        adopted: true,
        promptTyped: false,
      },
    });
    await setBenchOwner(bench, workspaceId, "absent");
    const owners = ownerReadingsOf(bench.deps);
    await owners.read(bench.deps, workspaceId);
    const views = readWorkspaceViews(bench.deps, new Map(), owners);
    const view = views.find((entry) => entry.workspaceId === workspaceId);
    expect(view).toBeDefined();
    expect(view?.owner).toEqual(success(null));
    expect(view?.own).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("STO-34: the views use the readings of the reconciliation", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = "wsown002";
    const name = "adopted-three";
    const { lifecycle } = await adoptWithOwner(bench, workspaceId, name, SECOND_OWNER);
    try {
      const owners = ownerReadingsOf(bench.deps);
      const before = bench.engine.calls().length;
      expect(owners.get(workspaceId)).toEqual(success(SECOND_OWNER));
      expect(bench.engine.calls().length).toBe(before);
      expect(ownerReadingsOf(bench.deps)).toBe(owners);
    } finally {
      lifecycle.stop();
    }
  } finally {
    await bench.stop();
  }
  const second = await makeLifecycleBench();
  try {
    const secondOwners = ownerReadingsOf(second.deps);
    expect(secondOwners.get("wsown002").kind).toBe("unknown");
  } finally {
    await second.stop();
  }
});
