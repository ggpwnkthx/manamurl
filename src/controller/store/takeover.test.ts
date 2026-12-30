import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { systemIdSource } from "../../shared/id-source";
import { success, unknown } from "../../shared/outcome";
import { controllerIdentityKind } from "../../shared/records/hosts";
import type { LifecycleData } from "../../shared/records/lifecycle-data";
import { workspaceKind } from "../../shared/records/projects";
import {
  type LifecycleBench,
  makeLifecycleBench,
  setBenchOwner,
} from "../../testing/lifecycle-bench";
import { makeOwnerDirectory } from "../../testing/owner-directory";
import { defaultScript } from "../../testing/test-supervisor";
import type { HostEngine } from "../containers/host-engine";
import { configLabel, type DiscoveryData } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { connectLifecycle } from "../lifecycle/host-events";
import { ownerPlace } from "../lifecycle/owner-place";
import { stopWorkspace } from "../lifecycle/stop";
import { ownIdentity } from "./controller-identity";
import { readOwnership } from "./ownership-record";
import { planTakeover, type TakeoverCommand, takeOver } from "./takeover";

const ADOPTED: LifecycleData = {
  taskPrompt: "Test task",
  attempt: 1,
  adopted: true,
  promptTyped: false,
  images: { workspace: "w1", helper: "h1" },
};

function operationId(index: number): string {
  return index.toString(16).padStart(32, "0");
}

async function setIdentity(bench: LifecycleBench, controllerId: string): Promise<void> {
  const stored = bench.deps.store.get(controllerIdentityKind, ["controller"]);
  if (!stored.found) {
    throw new Error("the bench has no controller identity");
  }
  const written = await bench.deps.store.put(controllerIdentityKind, {
    ...stored.item,
    controllerId,
  });
  if (written.kind !== "success") {
    throw new Error(`the controller identity was not saved: ${written.message}`);
  }
}

function command(
  workspaceId: string,
  index: number,
  expected: TakeoverCommand["expected"],
): TakeoverCommand {
  return {
    operationId: operationId(index),
    workspaceId,
    by: "person",
    expected,
  };
}

function quietLinks(bench: LifecycleBench): void {
  bench.deps.links.connect = async () =>
    success({
      protocol: 1,
      instance: "a".repeat(32),
      revision: 0,
      supports: [],
      needs: [],
    });
}

function discovery(workspaceId: string, projectId: string): DiscoveryData {
  return {
    workspaceId,
    workspaceName: "adopted-one",
    branch: "main",
    baseCommit: "a".repeat(40),
    harness: "claude",
    projectId,
    projectName: "Project One",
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
  };
}

function discoveryContainer(data: DiscoveryData): ContainerData {
  const config = configLabel(data);
  if (config.kind !== "success") {
    throw new Error(`configLabel failed: ${config.message}`);
  }
  const labels = {
    ...config.value,
    "manamurl.managed": "1",
    "manamurl.workspace": data.workspaceId,
    "manamurl.role": "workspace",
  };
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

function lostWriteEngine(base: HostEngine, blockReads: boolean): HostEngine {
  let writeDone = false;
  return {
    ...base,
    async run(args, stdin) {
      if (stdin !== undefined && stdin !== "" && !writeDone) {
        const result = await base.run(args, stdin);
        if (result.kind !== "success") {
          return result;
        }
        writeDone = true;
        return unknown("no_answer", "the owner directory gave no answer");
      }
      if (blockReads && writeDone) {
        return unknown("no_answer", "the owner directory gave no answer");
      }
      return await base.run(args, stdin);
    },
    async inspect(kind, name) {
      if (blockReads && writeDone) {
        return unknown("no_answer", "the owner directory gave no answer");
      }
      return await base.inspect(kind, name);
    },
  };
}

test("STO-38: two takeovers at the same time give one owner", async () => {
  // STO-38 asks for 100 trials, 10 at a time; they run in parallel batches.
  const first = await makeLifecycleBench();
  const second = await makeLifecycleBench();
  try {
    first.deps.ids = systemIdSource;
    second.deps.ids = systemIdSource;
    const firstId = "a".repeat(32);
    const secondId = "b".repeat(32);
    await setIdentity(first, firstId);
    await setIdentity(second, secondId);
    quietLinks(first);
    quietLinks(second);
    second.deps.hostOf = (hostId) => first.deps.hostOf(hostId);

    const trials = Array.from({ length: 100 }, (_, index) => index);
    for (let start = 0; start < trials.length; start += 10) {
      const batch = trials.slice(start, start + 10);
      await Promise.all(
        batch.map(async (index) => {
          const workspaceId = await first.addWorkspace({ state: "running", lifecycle: ADOPTED });
          const copied = await second.deps.store.put(workspaceKind, first.read(workspaceId));
          expect(copied.kind).toBe("success");
          await setBenchOwner(first, workspaceId, "absent");
          const [firstResult, secondResult] = await Promise.all([
            takeOver(first.deps, command(workspaceId, index + 1, "absent")),
            takeOver(second.deps, command(workspaceId, index + 1, "absent")),
          ]);
          const successes = [
            { result: firstResult, controllerId: firstId },
            { result: secondResult, controllerId: secondId },
          ].filter((entry) => entry.result.kind === "success");
          const changed = [firstResult, secondResult].filter(
            (result) => result.kind === "failure" && result.reason === "owner_changed",
          );
          expect(successes).toHaveLength(1);
          expect(changed).toHaveLength(1);
          const winner = successes[0];
          if (winner === undefined) {
            throw new Error("the takeovers had no owner");
          }
          const place = ownerPlace(first.deps, workspaceId);
          if (place.kind !== "success") {
            throw new Error(place.message);
          }
          const record = await readOwnership(place.value);
          expect(record.kind).toBe("success");
          if (record.kind === "success" && record.value.found) {
            expect(record.value.item.controllerId).toBe(winner.controllerId);
          } else {
            throw new Error("the ownership record is absent after the takeover");
          }
        }),
      );
    }
  } finally {
    await first.stop();
    await second.stop();
  }
});

test("STO-37: discovery changes no owner", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  const workspaceId = "wsadopt1";
  try {
    const earlier = {
      controllerId: "b".repeat(32),
      controllerName: "earlier controller",
    };
    bench.engine.seedVolume(workspaceNames(workspaceId).ownerVolume, {});
    await setBenchOwner(bench, workspaceId, earlier);
    const path = join(bench.directory, "owner", workspaceId, "owner.json");
    const before = readFileSync(path);
    const container = discoveryContainer(discovery(workspaceId, bench.projectId));

    await lifecycle.reconcile(bench.hostId, [container]);
    await lifecycle.settled();
    await lifecycle.reconcile(bench.hostId, [container]);
    await lifecycle.settled();
    await lifecycle.reconcile(bench.hostId, [container]);
    await lifecycle.settled();

    const stored = bench.deps.store.get(workspaceKind, [workspaceId]);
    expect(stored.found).toBe(true);
    if (stored.found) {
      expect(stored.item.lifecycle?.adopted).toBe(true);
    }
    expect(readFileSync(path).equals(before)).toBe(true);

    const taken = await takeOver(
      bench.deps,
      command(workspaceId, 1, { controllerId: earlier.controllerId, revision: 1 }),
    );
    expect(taken.kind).toBe("success");
    const place = ownerPlace(bench.deps, workspaceId);
    if (place.kind !== "success") {
      throw new Error(place.message);
    }
    const record = await readOwnership(place.value);
    expect(record.kind).toBe("success");
    if (record.kind === "success" && record.value.found) {
      expect(record.value.item.controllerId).toBe(ownIdentity(bench.deps.store).controllerId);
    } else {
      throw new Error("the ownership record is absent after the takeover");
    }
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("STO-38: a lost answer of the write is examined", async () => {
  const lost = await makeOwnerDirectory();
  const bench = await makeLifecycleBench();
  const originalHostOf = bench.deps.hostOf;
  try {
    const workspaceId = await bench.addWorkspace({ state: "stopped", lifecycle: ADOPTED });
    await setBenchOwner(bench, workspaceId, "absent");
    bench.deps.hostOf = (hostId) => {
      const result = originalHostOf(hostId);
      if (result.kind === "success") {
        return success({ ...result.value, engine: lostWriteEngine(lost.engine, false) });
      }
      return result;
    };
    const written = await takeOver(bench.deps, command(workspaceId, 1, "absent"));
    expect(written.kind).toBe("success");
  } finally {
    bench.deps.hostOf = originalHostOf;
    await bench.stop();
    await lost.remove();
  }

  const unread = await makeOwnerDirectory();
  const waiting = await makeLifecycleBench();
  const waitingHostOf = waiting.deps.hostOf;
  try {
    const workspaceId = await waiting.addWorkspace({ state: "stopped", lifecycle: ADOPTED });
    await setBenchOwner(waiting, workspaceId, "absent");
    waiting.deps.hostOf = (hostId) => {
      const result = waitingHostOf(hostId);
      if (result.kind === "success") {
        return success({ ...result.value, engine: lostWriteEngine(unread.engine, true) });
      }
      return result;
    };
    const result = await takeOver(waiting.deps, command(workspaceId, 2, "absent"));
    expect(result.kind).toBe("unknown");
    expect(waiting.read(workspaceId).lifecycle?.adopted).toBe(true);
  } finally {
    waiting.deps.hostOf = waitingHostOf;
    await waiting.stop();
    await unread.remove();
  }
});

test("STO-43: an adopted workspace of the own identifier needs a takeover", async () => {
  const bench = await makeLifecycleBench();
  try {
    const own = ownIdentity(bench.deps.store);
    const workspaceId = await bench.addWorkspace({ state: "stopped", lifecycle: ADOPTED });
    await setBenchOwner(bench, workspaceId, {
      controllerId: own.controllerId,
      controllerName: own.controllerName,
    });
    const blocked = await stopWorkspace(bench.deps, workspaceId);
    expect(blocked.kind).toBe("failure");
    if (blocked.kind === "failure") {
      expect(blocked.reason).toBe("adopted");
    }
    const taken = await takeOver(
      bench.deps,
      command(workspaceId, 1, { controllerId: own.controllerId, revision: 1 }),
    );
    expect(taken.kind).toBe("success");
    const after = await stopWorkspace(bench.deps, workspaceId);
    expect(after.kind).toBe("success");
    expect(bench.read(workspaceId).lifecycle?.adopted).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("STO-48: the plan shows the link of the owner", async () => {
  const owner = {
    controllerId: "b".repeat(32),
    controllerName: "earlier controller",
  };
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({
      answers: {
        hello: [
          {
            ok: {
              access: "none",
              protocol: 1,
              owner,
              ownerConnected: true,
            },
          },
        ],
      },
    }),
  });
  try {
    const workspaceId = await bench.addWorkspace({ state: "running", lifecycle: ADOPTED });
    await setBenchOwner(bench, workspaceId, owner);
    bench.engine.setContainer(workspaceNames(workspaceId).main, { running: true });
    const storePath = join(bench.deps.dirs.state, "store.db");
    const ownerPath = join(bench.directory, "owner", workspaceId, "owner.json");
    const storeBefore = readFileSync(storePath);
    const ownerBefore = readFileSync(ownerPath);

    const plan = await planTakeover(bench.deps, workspaceId);
    expect(plan.kind).toBe("success");
    if (plan.kind === "success") {
      expect(plan.value.owner).toEqual(owner);
      expect(plan.value.expected).toEqual({
        controllerId: owner.controllerId,
        revision: 1,
      });
      expect(plan.value.ownerConnected).toEqual(success(true));
      expect(plan.value.effect).toContain(owner.controllerName);
      expect(plan.value.effect).toContain("has a link to it now");
    }
    expect(readFileSync(storePath).equals(storeBefore)).toBe(true);
    expect(readFileSync(ownerPath).equals(ownerBefore)).toBe(true);

    bench.setSupervisor(defaultScript({ answers: { hello: [{ silent: true }] } }));
    const secondId = await bench.addWorkspace({ state: "running", lifecycle: ADOPTED });
    await setBenchOwner(bench, secondId, owner);
    bench.engine.setContainer(workspaceNames(secondId).main, { running: true });
    const pending = planTakeover(bench.deps, secondId);
    for (let index = 0; index < 10_000; index++) {
      if (bench.deps.links.get(secondId).found) {
        break;
      }
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    bench.clock.advance(60000);
    const noAnswer = await pending;
    expect(noAnswer.kind).toBe("success");
    if (noAnswer.kind === "success") {
      expect(noAnswer.value.ownerConnected.kind).toBe("unknown");
      expect(noAnswer.value.effect).toContain("It is not known");
    }
  } finally {
    await bench.stop();
  }
});

test("STO-49: a confirmed takeover works with a link of the owner", async () => {
  const owner = {
    controllerId: "b".repeat(32),
    controllerName: "earlier controller",
  };
  const secondControllerId = "c".repeat(32);
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({
      answers: {
        hello: [
          {
            ok: {
              access: "none",
              protocol: 1,
              owner,
              ownerConnected: true,
            },
          },
        ],
      },
    }),
  });
  try {
    await setIdentity(bench, secondControllerId);
    const workspaceId = await bench.addWorkspace({ state: "running", lifecycle: ADOPTED });
    await setBenchOwner(bench, workspaceId, owner);
    bench.engine.setContainer(workspaceNames(workspaceId).main, { running: true });
    const plan = await planTakeover(bench.deps, workspaceId);
    expect(plan.kind).toBe("success");
    if (plan.kind !== "success") {
      throw new Error(plan.message);
    }
    expect(plan.value.ownerConnected).toEqual(success(true));
    const taken = await takeOver(bench.deps, command(workspaceId, 1, plan.value.expected));
    expect(taken.kind).toBe("success");
    const place = ownerPlace(bench.deps, workspaceId);
    if (place.kind !== "success") {
      throw new Error(place.message);
    }
    const record = await readOwnership(place.value);
    expect(record.kind).toBe("success");
    if (record.kind === "success" && record.value.found) {
      expect(record.value.item.controllerId).toBe(secondControllerId);
    } else {
      throw new Error("the ownership record is absent after the takeover");
    }
  } finally {
    await bench.stop();
  }
});

test("STO-48: a plan that is old is refused", async () => {
  const owner = {
    controllerId: "b".repeat(32),
    controllerName: "earlier controller",
  };
  const present = {
    controllerId: "c".repeat(32),
    controllerName: "present controller",
  };
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({
      answers: {
        hello: [
          {
            ok: {
              access: "none",
              protocol: 1,
              owner,
              ownerConnected: false,
            },
          },
        ],
      },
    }),
  });
  try {
    const workspaceId = await bench.addWorkspace({ state: "running", lifecycle: ADOPTED });
    await setBenchOwner(bench, workspaceId, owner);
    bench.engine.setContainer(workspaceNames(workspaceId).main, { running: true });
    const plan = await planTakeover(bench.deps, workspaceId);
    expect(plan.kind).toBe("success");
    if (plan.kind !== "success") {
      throw new Error(plan.message);
    }
    await setBenchOwner(bench, workspaceId, present);
    const taken = await takeOver(bench.deps, command(workspaceId, 1, plan.value.expected));
    expect(taken.kind).toBe("failure");
    if (taken.kind === "failure") {
      expect(taken.reason).toBe("owner_changed");
      expect(taken.message).toContain(present.controllerName);
    }
  } finally {
    await bench.stop();
  }
});
