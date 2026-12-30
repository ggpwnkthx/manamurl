import { expect, test } from "bun:test";
import { makeLifecycleBench, setBenchOwner } from "../../testing/lifecycle-bench";
import { defaultScript } from "../../testing/test-supervisor";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { connectLifecycle, onHostOnline } from "./host-events";

function containerOf(workspaceId: string, running: boolean): ContainerData {
  const main = workspaceNames(workspaceId).main;
  return {
    id: `container-${workspaceId}`,
    name: main,
    labels: {
      "manamurl.managed": "1",
      "manamurl.role": "workspace",
      "manamurl.workspace": workspaceId,
    },
    running,
    image: "workspace-image",
    state: running ? "running" : "exited",
    mounts: [],
    addresses: [],
    raw: {},
  };
}

test("CMP-36: only active workspaces under control get a link", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const running = await bench.addWorkspace({ state: "running" });
    const stopped = await bench.addWorkspace({ state: "stopped" });
    const archived = await bench.addWorkspace({ state: "running", archived: true });
    const adopted = await bench.addWorkspace({
      state: "running",
      lifecycle: {
        taskPrompt: "Test task",
        attempt: 1,
        adopted: true,
        promptTyped: false,
      },
    });

    await lifecycle.reconcile(bench.hostId, [
      containerOf(running, true),
      containerOf(stopped, true),
      containerOf(archived, true),
      containerOf(adopted, true),
    ]);
    await lifecycle.settled();

    const hellos = (await bench.received()).filter((call) => call.method === "hello");
    expect(hellos).toHaveLength(1);
    expect(bench.supervisor(running)).toBeDefined();
    const runningLink = bench.deps.links.get(running);
    expect(runningLink.found).toBe(true);
    expect(bench.deps.links.get(stopped).found).toBe(false);
    expect(bench.deps.links.get(archived).found).toBe(false);
    expect(bench.deps.links.get(adopted).found).toBe(false);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("CMP-36: one link that fails does not hold the others", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const first = await bench.addWorkspace({ state: "running" });
    const second = await bench.addWorkspace({ state: "running" });
    const third = await bench.addWorkspace({ state: "running" });

    const silent = defaultScript({ answers: { hello: [{ silent: true }] } });
    const regular = defaultScript();
    const originalConnect = bench.deps.links.connect.bind(bench.deps.links);
    bench.deps.links.connect = async (workspaceId: string) => {
      bench.setSupervisor(workspaceId === first ? silent : regular);
      return await originalConnect(workspaceId);
    };

    const opened = new Set<string>();
    let resolveOthers: (() => void) | undefined;
    const othersOpened = new Promise<void>((resolve) => {
      resolveOthers = resolve;
    });
    const removeStatus = bench.deps.links.onStatus((workspaceId, status) => {
      if (status.state !== "open") {
        return;
      }
      if (workspaceId !== second && workspaceId !== third) {
        return;
      }
      opened.add(workspaceId);
      if (opened.size === 2) {
        resolveOthers?.();
      }
    });

    await lifecycle.reconcile(bench.hostId, [
      containerOf(first, true),
      containerOf(second, true),
      containerOf(third, true),
    ]);
    await othersOpened;

    const secondLink = bench.deps.links.get(second);
    const thirdLink = bench.deps.links.get(third);
    expect(secondLink.found).toBe(true);
    if (secondLink.found) {
      expect(secondLink.item.status().state).toBe("open");
    }
    expect(thirdLink.found).toBe(true);
    if (thirdLink.found) {
      expect(thirdLink.item.status().state).toBe("open");
    }

    removeStatus();
    bench.clock.advance(60_000);
    await lifecycle.settled();
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("CMP-36: a list that is not known opens no link", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    await onHostOnline(bench.deps, bench.hostId);
    expect(await bench.received()).toEqual([]);

    await lifecycle.reconcile(bench.hostId, [containerOf(workspaceId, true)]);
    await lifecycle.settled();
    const link = bench.deps.links.get(workspaceId);
    expect(link.found).toBe(true);
    if (link.found) {
      expect(link.item.status().state).toBe("open");
    }
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("CMP-36: the controller connects only to its own workspaces on a shared host", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const ownRunning = await bench.addWorkspace({ state: "running" });
    const ownArchived = await bench.addWorkspace({ state: "running", archived: true });
    const ownStopped = await bench.addWorkspace({ state: "stopped" });
    const otherRunning = await bench.addWorkspace({ state: "running" });
    const otherArchived = await bench.addWorkspace({ state: "running", archived: true });
    const otherStopped = await bench.addWorkspace({ state: "stopped" });
    const otherOwner = { controllerId: "b".repeat(32), controllerName: "other-controller" };
    await setBenchOwner(bench, otherRunning, otherOwner);
    await setBenchOwner(bench, otherArchived, otherOwner);
    await setBenchOwner(bench, otherStopped, otherOwner);

    await lifecycle.reconcile(bench.hostId, [
      containerOf(ownRunning, true),
      containerOf(ownArchived, true),
      containerOf(ownStopped, true),
      containerOf(otherRunning, true),
      containerOf(otherArchived, true),
      containerOf(otherStopped, true),
    ]);
    await lifecycle.settled();

    const hellos = (await bench.received()).filter((call) => call.method === "hello");
    expect(hellos).toHaveLength(1);
    const ownHellos = (await bench.supervisor(ownRunning).received()).filter(
      (call) => call.method === "hello",
    );
    expect(ownHellos).toEqual(hellos);
    expect(bench.deps.links.get(ownRunning).found).toBe(true);
    expect(bench.deps.links.get(ownArchived).found).toBe(false);
    expect(bench.deps.links.get(ownStopped).found).toBe(false);
    expect(bench.deps.links.get(otherRunning).found).toBe(false);
    expect(bench.deps.links.get(otherArchived).found).toBe(false);
    expect(bench.deps.links.get(otherStopped).found).toBe(false);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});
