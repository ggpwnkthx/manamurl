import { expect, test } from "bun:test";
import type { StateChanges } from "../../shared/link/state-event";
import { failure, type Outcome, success } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { makeLifecycleBench, setBenchOwner } from "../../testing/lifecycle-bench";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import type { LinkStatus, WorkspaceLink } from "../transport/workspace-link";
import { linkOf, onLinkOpen, onLinkStatus, onStateEvent, openLink } from "./control";
import { connectLifecycle } from "./host-events";
import { archiveWorkspace } from "./marks";
import { restartWorkspace } from "./restart";
import { type StartStep, startWorkspace } from "./start";
import { stopWorkspace } from "./stop";

const INSTANCE = "a".repeat(32);
const LIFECYCLE_WITH_IMAGES = {
  taskPrompt: "Test task",
  attempt: 1,
  adopted: false,
  promptTyped: false,
  images: { workspace: "w1", helper: "h1" },
};
const READ_COMMANDS: ReadonlySet<string> = new Set(["ps", "inspect", "version"]);

function mainContainer(workspaceId: string, running: boolean): ContainerData {
  const names = workspaceNames(workspaceId);
  return {
    id: "1".repeat(64),
    name: names.main,
    labels: { "manamurl.workspace": workspaceId },
    running,
    image: "w1",
    state: running ? "running" : "exited",
    mounts: [],
    addresses: [],
    raw: {
      State: {
        Running: running,
        OOMKilled: false,
      },
    },
  };
}

test("CMP-36: a listener gets each new link and its events", async () => {
  const bench = await makeLifecycleBench();
  try {
    const controller = { lifecycle: bench.deps };
    const first = await bench.addWorkspace({ state: "running" });
    const second = await bench.addWorkspace({ state: "running" });
    const opened: { workspaceId: string; link: WorkspaceLink }[] = [];
    const removeOpen = onLinkOpen(controller, (workspaceId, link) => {
      opened.push({ workspaceId, link });
    });
    const portCalls: { workspaceId: string; changes: StateChanges }[] = [];
    let resolvePorts: (() => void) | undefined;
    const portsSeen = new Promise<void>((resolve) => {
      resolvePorts = resolve;
    });
    const removePorts = onStateEvent(controller, "ports", (workspaceId, changes) => {
      portCalls.push({ workspaceId, changes });
      resolvePorts?.();
    });
    const terminalCalls: { workspaceId: string; changes: StateChanges }[] = [];
    const removeTerminals = onStateEvent(controller, "terminals", (workspaceId, changes) => {
      terminalCalls.push({ workspaceId, changes });
    });

    await bench.deps.links.connect(first);
    await bench.deps.links.connect(second);
    expect(opened.map((entry) => entry.workspaceId).sort()).toEqual([first, second].sort());
    const firstLink = bench.deps.links.get(first);
    expect(firstLink.found).toBe(true);
    if (firstLink.found) {
      expect(opened.find((entry) => entry.workspaceId === first)?.link).toBe(firstLink.item);
    }

    const changes: StateChanges = { set: { ports: [] }, removed: [] };
    await bench.supervisor(first).send({
      event: "ports",
      data: { instance: INSTANCE, revision: 1, changes },
    });
    await portsSeen;
    expect(portCalls).toHaveLength(1);
    expect(portCalls[0]?.workspaceId).toBe(first);
    expect(portCalls[0]?.changes).toEqual(changes);
    expect(terminalCalls).toHaveLength(0);

    removePorts();
    removeTerminals();
    let resolveSentinel: (() => void) | undefined;
    const sentinelSeen = new Promise<void>((resolve) => {
      resolveSentinel = resolve;
    });
    const removeSentinel = onStateEvent(controller, "terminals", () => {
      removeSentinel();
      resolveSentinel?.();
    });
    await bench.supervisor(first).send({
      event: "ports",
      data: {
        instance: INSTANCE,
        revision: 2,
        changes: { set: { ports: ["8080"] }, removed: [] },
      },
    });
    await bench.supervisor(first).send({
      event: "terminals",
      data: { instance: INSTANCE, revision: 3, changes: { set: {}, removed: [] } },
    });
    await sentinelSeen;
    expect(portCalls).toHaveLength(1);
    expect(terminalCalls).toHaveLength(0);

    removeOpen();
    const third = await bench.addWorkspace({ state: "running" });
    await bench.deps.links.connect(third);
    expect(opened).toHaveLength(2);
  } finally {
    await bench.stop();
  }
});

test("CMP-36: a link that is down is not open", async () => {
  const bench = await makeLifecycleBench();
  try {
    const controller = { lifecycle: bench.deps };
    const withLink = await bench.addWorkspace({ state: "running" });
    const withoutLink = await bench.addWorkspace({ state: "running" });
    await bench.deps.links.connect(withLink);

    const statuses: { workspaceId: string; status: LinkStatus }[] = [];
    let resolveDown: (() => void) | undefined;
    const downSeen = new Promise<void>((resolve) => {
      resolveDown = resolve;
    });
    const removeStatus = onLinkStatus(controller, (workspaceId, status) => {
      statuses.push({ workspaceId, status });
      if (workspaceId === withLink && status.state === "down") {
        resolveDown?.();
      }
    });

    await bench.supervisor(withLink).stop();
    await downSeen;
    expect(
      statuses.some((entry) => entry.workspaceId === withLink && entry.status.state === "down"),
    ).toBe(true);
    expect(openLink(controller, withLink).found).toBe(false);
    expect(linkOf(controller, withLink).found).toBe(true);
    expect(openLink(controller, withoutLink).found).toBe(false);
    expect(linkOf(controller, withoutLink).found).toBe(false);
    removeStatus();
  } finally {
    await bench.stop();
  }
});

test("STO-33: a different controller changes nothing", async () => {
  const bench = await makeLifecycleBench();
  try {
    const newWorkspace = async (): Promise<string> => {
      const workspaceId = await bench.addWorkspace({
        state: "running",
        agentStartMark: "started",
        lifecycle: LIFECYCLE_WITH_IMAGES,
      });
      const names = workspaceNames(workspaceId);
      bench.engine.setContainer(names.main, { running: true });
      await setBenchOwner(bench, workspaceId, {
        controllerId: "b".repeat(32),
        controllerName: "the other controller",
      });
      return workspaceId;
    };
    const startId = await newWorkspace();
    const stopId = await newWorkspace();
    const restartId = await newWorkspace();
    const archiveId = await newWorkspace();
    const before = bench.engine.calls().length;

    const started = await startWorkspace(bench.deps, startId, "first_start");
    expect(started.kind).toBe("failure");
    if (started.kind === "failure") {
      expect(started.reason).toBe("not_owner");
    }
    const again = await stopWorkspace(bench.deps, startId);
    expect(again.kind).toBe("failure");
    if (again.kind === "failure") {
      expect(again.reason).toBe("adopted");
    }
    const stopped = await stopWorkspace(bench.deps, stopId);
    expect(stopped.kind).toBe("failure");
    if (stopped.kind === "failure") {
      expect(stopped.reason).toBe("not_owner");
    }
    const restarted = await restartWorkspace(bench.deps, restartId);
    expect(restarted.kind).toBe("failure");
    if (restarted.kind === "failure") {
      expect(restarted.reason).toBe("not_owner");
    }
    const archived = await archiveWorkspace(bench.deps, archiveId);
    expect(archived.kind).toBe("success");
    if (archived.kind === "success") {
      expect(archived.value.stopped.kind).toBe("failure");
      if (archived.value.stopped.kind === "failure") {
        expect(archived.value.stopped.reason).toBe("not_owner");
      }
    }
    for (const workspaceId of [startId, stopId, restartId, archiveId]) {
      expect(bench.read(workspaceId).state).toBe("running");
    }
    const calls = bench.engine.calls().slice(before);
    expect(calls.every((call) => READ_COMMANDS.has(call[0] ?? ""))).toBe(true);
  } finally {
    await bench.stop();
  }
});

test("STO-33: a reconciliation leaves the workspace of a different owner", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const workspaceId = await bench.addWorkspace({
      state: "error",
      agentStartMark: "started",
      lifecycle: LIFECYCLE_WITH_IMAGES,
    });
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: true });
    await setBenchOwner(bench, workspaceId, {
      controllerId: "b".repeat(32),
      controllerName: "the other controller",
    });
    await lifecycle.reconcile(bench.hostId, [mainContainer(workspaceId, true)]);
    await lifecycle.settled();
    expect(bench.engine.calls().some((call) => call[0] === "stop")).toBe(false);
    expect(bench.read(workspaceId).state).toBe("error");
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("STO-33: an owner that is not known refuses", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({
      state: "running",
      agentStartMark: "started",
      lifecycle: LIFECYCLE_WITH_IMAGES,
    });
    await setBenchOwner(bench, workspaceId, "no_answer");
    const result = await stopWorkspace(bench.deps, workspaceId);
    expect(result.kind).toBe("unknown");
    expect(bench.read(workspaceId).state).toBe("running");
  } finally {
    await bench.stop();
  }
});

test("STO-33: a first start works without a record and not with a different owner", async () => {
  const bench = await makeLifecycleBench();
  try {
    const first = await bench.addWorkspace({ state: "creating", agentStartMark: "none" });
    await setBenchOwner(bench, first, "absent");
    const started = await startWorkspace(bench.deps, first, "first_start");
    expect(started).toEqual(success({ state: "running" }));
    expect(bench.read(first).state).toBe("running");

    const second = await bench.addWorkspace({
      state: "creating",
      agentStartMark: "none",
    });
    await setBenchOwner(bench, second, {
      controllerId: "b".repeat(32),
      controllerName: "the other controller",
    });
    const refused = await startWorkspace(bench.deps, second, "first_start");
    expect(refused.kind).toBe("failure");
  } finally {
    await bench.stop();
  }
});

test("STO-33: a failed first build can start again", async () => {
  let attempts = 0;
  const steps: StartStep[] = [
    {
      name: "images",
      run: async (): Promise<Outcome<true>> => {
        attempts += 1;
        if (attempts === 1) {
          return failure("build_failed", "the first build failed");
        }
        return success(true);
      },
    },
  ];
  const bench = await makeLifecycleBench({ steps });
  try {
    const workspaceId = await bench.addWorkspace({ state: "creating", agentStartMark: "none" });
    const stored = bench.deps.store.get(workspaceKind, [workspaceId]);
    if (stored.found && stored.item.lifecycle !== undefined) {
      const lifecycle = { ...stored.item.lifecycle };
      delete lifecycle.images;
      await bench.deps.store.put(workspaceKind, { ...stored.item, lifecycle });
    }
    await setBenchOwner(bench, workspaceId, "absent");

    const first = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(first.kind).toBe("failure");
    if (first.kind === "failure") {
      expect(first.reason).toBe("build_failed");
    }
    expect(bench.read(workspaceId).state).toBe("error");

    const second = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(second).toEqual(success({ state: "running" }));
    expect(bench.read(workspaceId).state).toBe("running");
  } finally {
    await bench.stop();
  }
});

test("STO-33: a missing record is refused after the first agent start", async () => {
  const bench = await makeLifecycleBench();
  try {
    const stoppedId = await bench.addWorkspace({
      state: "stopped",
      agentStartMark: "started",
      lifecycle: LIFECYCLE_WITH_IMAGES,
    });
    await setBenchOwner(bench, stoppedId, "absent");
    const started = await startWorkspace(bench.deps, stoppedId, "other_start");
    expect(started.kind).toBe("failure");
    if (started.kind === "failure") {
      expect(started.reason).toBe("no_record");
    }
    expect(bench.read(stoppedId).state).toBe("stopped");

    const runningId = await bench.addWorkspace({
      state: "running",
      agentStartMark: "started",
      lifecycle: LIFECYCLE_WITH_IMAGES,
    });
    await setBenchOwner(bench, runningId, "absent");
    const stopped = await stopWorkspace(bench.deps, runningId);
    expect(stopped.kind).toBe("failure");
    if (stopped.kind === "failure") {
      expect(stopped.reason).toBe("no_record");
    }
    expect(bench.read(runningId).state).toBe("running");
  } finally {
    await bench.stop();
  }
});

test("STO-33: a different owner is refused with the mark none", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({
      state: "stopped",
      agentStartMark: "none",
      lifecycle: LIFECYCLE_WITH_IMAGES,
    });
    await setBenchOwner(bench, workspaceId, {
      controllerId: "b".repeat(32),
      controllerName: "the other controller",
    });
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("not_owner");
    }
    expect(bench.read(workspaceId).state).toBe("stopped");
  } finally {
    await bench.stop();
  }
});

test("STO-33: a first start reads no ownership record before its images are known", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ state: "creating", agentStartMark: "none" });
    const stored = bench.deps.store.get(workspaceKind, [workspaceId]);
    if (stored.found && stored.item.lifecycle !== undefined) {
      const lifecycle = { ...stored.item.lifecycle };
      delete lifecycle.images;
      await bench.deps.store.put(workspaceKind, { ...stored.item, lifecycle });
    }
    let imagesRan = false;
    const ownerCallsBeforeImages: string[][] = [];
    const originalHostOf = bench.deps.hostOf;
    bench.deps.hostOf = (hostId) => {
      const host = originalHostOf(hostId);
      if (host.kind !== "success") {
        return host;
      }
      const engine = host.value.engine;
      const beforeCommand = (args: string[]): void => {
        if (!imagesRan && args.some((arg) => arg.includes("-owner:"))) {
          ownerCallsBeforeImages.push([...args]);
        }
      };
      const wrapped = {
        facts: engine.facts,
        read: async (args: string[]) => {
          beforeCommand(args);
          return await engine.read(args);
        },
        change: async (args: string[], stdin?: string) => {
          beforeCommand(args);
          return await engine.change(args, stdin);
        },
        run: async (args: string[], stdin?: string) => {
          beforeCommand(args);
          return await engine.run(args, stdin);
        },
        inspect: async (kind: Parameters<typeof engine.inspect>[0], name: string) => {
          beforeCommand(["inspect", kind, name]);
          return await engine.inspect(kind, name);
        },
        readHostFile: async (path: string) => {
          beforeCommand(["readHostFile", path]);
          return await engine.readHostFile(path);
        },
        openStream: (args: string[]) => {
          beforeCommand(args);
          return engine.openStream(args);
        },
      };
      return { ...host, value: { ...host.value, engine: wrapped } };
    };
    const originalSteps = [...bench.deps.steps];
    bench.deps.steps.splice(
      0,
      bench.deps.steps.length,
      ...originalSteps.map((step) =>
        step.name === "images"
          ? {
              name: step.name,
              run: async (context: Parameters<typeof step.run>[0]) => {
                imagesRan = true;
                return await step.run(context);
              },
            }
          : step,
      ),
    );
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result).toEqual(success({ state: "running" }));
    expect(ownerCallsBeforeImages).toEqual([]);
  } finally {
    await bench.stop();
  }
});

test("STO-33: a first start that is tried again passes the containers step", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({
      state: "creating",
      agentStartMark: "none",
      lifecycle: LIFECYCLE_WITH_IMAGES,
    });
    await setBenchOwner(bench, workspaceId, "absent");
    await bench.engine.change(["volume", "rm", workspaceNames(workspaceId).ownerVolume]);
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result).toEqual(success({ state: "running" }));
  } finally {
    await bench.stop();
  }
});
