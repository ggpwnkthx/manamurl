import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { notKnown } from "../../shared/known";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import type { ContainerData } from "../engine-results/container-list";
import { type EngineAccess, READ_TIME_LIMIT_MS } from "../engine-results/engine";
import { openStore, type Store } from "../store/store";
import { checkHost, type ReconcileHost } from "./host-check";
import { type HostRecords, openHostRecords } from "./host-records";
import type { HostStatus } from "./host-state";

const VERSION_RULE = {
  match: ["version"],
  answer: { stdout: '{"Version":"5.4.0"}\n' },
};

const HANG_RULE = {
  match: ["version"],
  answer: { hang: true as const },
};

type Setup = {
  readonly directory: string;
  readonly clock: TestClock;
  readonly store: Store;
  readonly records: HostRecords;
  readonly hostId: string;
  readonly fake: FakeEngine;
  readonly engine: EngineAccess;
};

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup !== undefined) {
      await cleanup();
    }
  }
});

async function makeSetup(): Promise<Setup> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-host-check-"));
  const clock = new TestClock(1000);
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock,
  });
  if (opened.kind !== "success") {
    throw new Error(`the store did not open: ${opened.kind}`);
  }
  const store = opened.value;
  const records = openHostRecords(store, new SequenceIdSource());
  const added = await records.add({
    name: "Test host",
    logins: false,
    maxWorkspaces: 20,
  });
  if (added.kind !== "success") {
    throw new Error(`the host was not added: ${added.kind}`);
  }
  const hostId = added.value.id;
  const fake = await makeFakeEngine("podman");
  cleanups.push(async () => {
    fake.remove();
    await store.close();
    await rm(directory, { recursive: true, force: true });
  });
  const engine: EngineAccess = {
    kind: "podman",
    program: fake.program,
    route: { kind: "local" },
    clock,
  };
  return { directory, clock, store, records, hostId, fake, engine };
}

function startingStatus(): HostStatus {
  return { state: "connecting", containers: notKnown("no host check since the start") };
}

function containerJson(id: string, name: string): Record<string, unknown> {
  return {
    Id: id,
    Name: `/${name}`,
    Config: {
      Labels: { "manamurl.managed": "1" },
      Image: "example.invalid/image:latest",
    },
    State: { Status: "running", Running: true },
    Mounts: [],
    NetworkSettings: { Networks: {} },
  };
}

async function waitForCalls(fake: FakeEngine, count: number): Promise<void> {
  const deadline = systemClock.now() + 5000;
  while (fake.calls().length < count) {
    if (systemClock.now() > deadline) {
      throw new Error(`the fake engine did not get ${count} calls`);
    }
    await new Promise<void>((resolve) => {
      systemClock.after(1, resolve);
    });
  }
}

describe("host check", () => {
  test("ENG-24: an engine without an answer makes the host offline", async () => {
    const setup = await makeSetup();
    setup.fake.setRules([HANG_RULE, { match: ["ps"], answer: { hang: true } }]);
    const reconcileCalls: { hostId: string; containers: readonly ContainerData[] }[] = [];
    const reconcile: ReconcileHost = async (hostId, containers) => {
      reconcileCalls.push({ hostId, containers });
    };
    const status: HostStatus = {
      state: "online",
      containers: notKnown("old"),
      lastGoodCheck: 500,
    };

    const pending = checkHost(
      { records: setup.records, clock: setup.clock, reconcile },
      setup.hostId,
      setup.engine,
      status,
    );
    setup.clock.advance(READ_TIME_LIMIT_MS + 2000);
    const next = await pending;

    expect(next.state).toBe("offline");
    expect(next.cause).toBe("Time limit");
    expect(next.lastGoodCheck).toBe(500);
    expect(next.containers).toEqual(notKnown("Time limit"));
    expect(reconcileCalls).toHaveLength(0);
  });

  test("ENG-26: a check of an online host reads the containers", async () => {
    const setup = await makeSetup();
    setup.fake.setRules([VERSION_RULE, { match: ["ps"], answer: { stdout: "" } }]);
    const reconcile: ReconcileHost = async () => {};
    const status: HostStatus = {
      state: "online",
      containers: notKnown("old"),
    };

    const next = await checkHost(
      { records: setup.records, clock: setup.clock, reconcile },
      setup.hostId,
      setup.engine,
      status,
    );

    expect(next.state).toBe("online");
    const commands = setup.fake.calls().map((call) => call.argv[0]);
    expect(commands).toEqual(["version", "ps"]);
  });

  test("ENG-37: a host that gives no list stays online", async () => {
    const setup = await makeSetup();
    setup.fake.setRules([VERSION_RULE, { match: ["ps"], answer: { hang: true } }]);
    const reconcileCalls: { hostId: string; containers: readonly ContainerData[] }[] = [];
    const reconcile: ReconcileHost = async (hostId, containers) => {
      reconcileCalls.push({ hostId, containers });
    };

    const pending = checkHost(
      { records: setup.records, clock: setup.clock, reconcile },
      setup.hostId,
      setup.engine,
      startingStatus(),
    );
    await waitForCalls(setup.fake, 2);
    setup.clock.advance(READ_TIME_LIMIT_MS + 2000);
    const next = await pending;

    expect(next.state).toBe("online");
    expect(next.containers.known).toBe(false);
    if (next.containers.known) {
      throw new Error("the containers of the host are known");
    }
    expect(next.containers.cause).toBe("Time limit");
    expect(reconcileCalls).toHaveLength(0);
  });

  test("HST-45: a list starts the reconciliation", async () => {
    const setup = await makeSetup();
    const firstId = "a".repeat(64);
    const secondId = "b".repeat(64);
    setup.fake.setRules([
      VERSION_RULE,
      { match: ["ps"], answer: { stdout: `${firstId}\n${secondId}\n` } },
      {
        match: ["container", "inspect"],
        answer: {
          stdout: JSON.stringify([
            containerJson(firstId, "first"),
            containerJson(secondId, "second"),
          ]),
        },
      },
    ]);
    const reconcileCalls: { hostId: string; containers: readonly ContainerData[] }[] = [];
    const reconcile: ReconcileHost = async (hostId, containers) => {
      reconcileCalls.push({ hostId, containers });
    };
    const deps = { records: setup.records, clock: setup.clock, reconcile };

    const first = await checkHost(deps, setup.hostId, setup.engine, startingStatus());
    expect(first.state).toBe("online");
    expect(reconcileCalls).toHaveLength(1);
    expect(reconcileCalls[0]?.hostId).toBe(setup.hostId);
    expect(reconcileCalls[0]?.containers.map((container) => container.name)).toEqual([
      "first",
      "second",
    ]);

    setup.fake.setRules([VERSION_RULE, { match: ["ps"], answer: { stdout: "" } }]);
    const second = await checkHost(deps, setup.hostId, setup.engine, first);
    expect(second.state).toBe("online");
    expect(reconcileCalls).toHaveLength(2);
    expect(reconcileCalls[1]?.hostId).toBe(setup.hostId);
    expect(reconcileCalls[1]?.containers).toEqual([]);
  });

  test("HST-48: the time of the last good check stays for an offline host", async () => {
    const setup = await makeSetup();
    setup.fake.setRules([VERSION_RULE, { match: ["ps"], answer: { stdout: "" } }]);
    const reconcile: ReconcileHost = async () => {};
    const deps = { records: setup.records, clock: setup.clock, reconcile };

    const good = await checkHost(deps, setup.hostId, setup.engine, startingStatus());
    expect(good.state).toBe("online");
    expect(good.lastGoodCheck).toBe(1000);

    setup.clock.advance(45000);
    setup.fake.setRules([HANG_RULE, { match: ["ps"], answer: { hang: true } }]);
    const pending = checkHost(deps, setup.hostId, setup.engine, good);
    await waitForCalls(setup.fake, 3);
    setup.clock.advance(READ_TIME_LIMIT_MS + 2000);
    const bad = await pending;
    expect(bad.state).toBe("offline");
    expect(bad.lastGoodCheck).toBe(1000);

    await setup.store.close();
    const reopened = await openStore({
      stateDirectory: setup.directory,
      kinds: ALL_RECORD_KINDS,
      clock: setup.clock,
    });
    if (reopened.kind !== "success") {
      throw new Error(`the store did not open again: ${reopened.kind}`);
    }
    const reopenedStore = reopened.value;
    try {
      const records = openHostRecords(reopenedStore, new SequenceIdSource());
      const stored = records.get(setup.hostId);
      expect(stored.found).toBe(true);
      if (!stored.found) {
        throw new Error("the host is missing from the store");
      }
      expect(stored.item.lastGoodCheck).toBe(1000);
    } finally {
      await reopenedStore.close();
    }
  });
});
