import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { notKnown } from "../../shared/known";
import { success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { type EngineAccess, READ_TIME_LIMIT_MS } from "../engine-results/engine";
import { openStore } from "../store/store";
import { CHECK_INTERVAL_MS, startCheckLoop } from "./check-loop";
import { checkHost } from "./host-check";
import { openHostRecords } from "./host-records";
import { createHostService } from "./host-service";
import type { HostStatus } from "./host-state";

const MARK = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const MARK_VOLUME = JSON.stringify([
  { Name: "manamurl-host", Labels: { "manamurl.managed": "1", "manamurl.host": MARK } },
]);

function podmanInfo(version: string): string {
  return JSON.stringify({
    version: { Version: version },
    host: {
      security: {
        rootless: true,
        seccompEnabled: true,
        apparmorEnabled: false,
        selinuxEnabled: false,
      },
      serviceIsRemote: false,
    },
    store: { volumePath: "/var/lib/containers/storage" },
  });
}

function normalRules(
  version: string,
  psAnswer: { stdout: string } | { hang: true } = { stdout: "" },
): Parameters<FakeEngine["setRules"]>[0] {
  return [
    { match: ["info"], answer: { stdout: podmanInfo(version) } },
    { match: ["volume", "inspect", "manamurl-host"], answer: { stdout: MARK_VOLUME } },
    { match: ["version"], answer: { stdout: JSON.stringify({ Version: version }) } },
    { match: ["ps"], answer: psAnswer },
  ];
}

function onlineStatus(): HostStatus {
  return {
    state: "online",
    containers: notKnown("No host check yet"),
  };
}

async function waitFor(condition: () => boolean): Promise<void> {
  const deadline = systemClock.now() + 10000;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error("Timed out waiting for condition");
    }
    await new Promise<void>((resolve) => systemClock.after(1, resolve));
  }
}

function engineAccess(fake: FakeEngine, clock: TestClock): EngineAccess {
  return {
    kind: "podman",
    route: { kind: "local" },
    program: fake.program,
    clock,
  };
}

function factsVersion(status: HostStatus): string | undefined {
  if (status.facts === undefined) {
    return undefined;
  }
  const version = status.facts.engine.version;
  return version.known ? version.value : undefined;
}

function statusVersion(status: HostStatus): string | undefined {
  if (status.state !== "online") {
    return undefined;
  }
  return factsVersion(status);
}

test("ENG-25: two checks are not more than 45 seconds apart", async () => {
  const clock = new TestClock(1000);
  const durations = [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 10000];
  const starts: number[] = [];
  let statusCount = 0;
  const loop = startCheckLoop({
    clock,
    examine: async () => onlineStatus(),
    check: () => {
      const duration = durations[starts.length] ?? 0;
      starts.push(clock.now());
      return new Promise<HostStatus>((resolve) => {
        clock.after(duration, () => resolve(onlineStatus()));
      });
    },
    onStatus: (status) => {
      if (status.state === "online") {
        statusCount += 1;
      }
    },
  });
  try {
    await waitFor(() => starts.length === 1);
    for (let index = 0; index < durations.length - 1; index += 1) {
      const duration = durations[index] ?? 0;
      const targetStatusCount = index + 1;
      clock.advance(duration);
      await waitFor(() => statusCount >= targetStatusCount);
      clock.advance(CHECK_INTERVAL_MS - duration);
      await waitFor(() => starts.length === index + 2);
    }
    expect(starts.length).toBe(10);
    for (let index = 1; index < starts.length; index += 1) {
      const current = starts[index] ?? 0;
      const previous = starts[index - 1] ?? 0;
      expect(current - previous).toBeLessThanOrEqual(45000);
    }
  } finally {
    loop.stop();
  }
});

test("ENG-27: a value that was not known is read again", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-check-loop-"));
  const fake = await makeFakeEngine("podman");
  try {
    const clock = new TestClock(1000);
    const opened = await openStore({
      stateDirectory: directory,
      kinds: ALL_RECORD_KINDS,
      clock,
    });
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    const store = opened.value;
    try {
      const ids = new SequenceIdSource();
      const records = openHostRecords(store, ids);
      const added = await records.add({
        name: "host-1",
        engine: "podman",
        logins: false,
        maxWorkspaces: 20,
      });
      expect(added.kind).toBe("success");
      if (added.kind !== "success") {
        return;
      }
      const hostId = added.value.id;
      fake.setRules([
        { match: ["version"], answer: { stdout: JSON.stringify({ Version: "5.4.0" }) } },
        { match: ["ps"], times: 1, answer: { hang: true } },
        { match: ["ps"], answer: { stdout: "" } },
      ]);
      const statuses: HostStatus[] = [];
      let latest: HostStatus = { state: "connecting", containers: notKnown("Starting") };
      const loop = startCheckLoop({
        clock,
        examine: async () => onlineStatus(),
        check: async () =>
          checkHost(
            { records, clock, reconcile: async () => {} },
            hostId,
            engineAccess(fake, clock),
            latest,
          ),
        onStatus: (status) => {
          latest = status;
          statuses.push(status);
        },
      });
      try {
        await waitFor(() => fake.calls().length >= 2);
        clock.advance(READ_TIME_LIMIT_MS);
        await waitFor(() => {
          const online = statuses.filter((status) => status.state === "online");
          return online.length >= 2 && (online[1]?.containers.known ?? false);
        });
        const online = statuses.filter((status) => status.state === "online");
        expect(online[0]?.containers).toEqual(notKnown("Time limit"));
        expect(online[1]?.containers.known).toBe(true);
        if (online[1]?.containers.known) {
          expect(online[1].containers.value).toEqual([]);
        }
      } finally {
        loop.stop();
      }
    } finally {
      await store.close();
    }
  } finally {
    fake.remove();
    await rm(directory, { recursive: true, force: true });
  }
});

test("HST-21: a host that comes back is examined first", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-check-loop-"));
  const fake = await makeFakeEngine("podman");
  try {
    const clock = new TestClock(1000);
    const opened = await openStore({
      stateDirectory: directory,
      kinds: ALL_RECORD_KINDS,
      clock,
    });
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    const store = opened.value;
    try {
      const ids = new SequenceIdSource();
      const records = openHostRecords(store, ids);
      const added = await records.add({
        name: "host-1",
        engine: "podman",
        logins: false,
        maxWorkspaces: 20,
      });
      expect(added.kind).toBe("success");
      if (added.kind !== "success") {
        return;
      }
      const hostId = added.value.id;
      const engine = engineAccess(fake, clock);
      const service = createHostService({
        records,
        clock,
        ids,
        accessOf: () =>
          success({
            route: { kind: "local" },
            programs: { podman: engine, docker: { ...engine, kind: "docker" } },
            clock,
            ids,
          }),
        countWorkspaces: () => 0,
        canRead: () => true,
        reconcile: async () => {},
      });
      fake.setRules(normalRules("5.0.0"));
      service.startChecks();
      try {
        await waitFor(() => statusVersion(service.status(hostId)) === "5.0.0");

        fake.setRules([
          { match: ["version"], answer: { hang: true } },
          { match: ["ps"], answer: { hang: true } },
        ]);
        const beforeCheck = fake.calls().length;
        clock.advance(CHECK_INTERVAL_MS);
        await waitFor(() =>
          fake
            .calls()
            .slice(beforeCheck)
            .some((call) => call.argv[0] === "version"),
        );
        clock.advance(READ_TIME_LIMIT_MS);
        fake.setRules([
          { match: ["info"], answer: { stdout: podmanInfo("5.1.0") } },
          { match: ["volume", "inspect", "manamurl-host"], answer: { hang: true } },
          { match: ["version"], answer: { stdout: JSON.stringify({ Version: "5.1.0" }) } },
          { match: ["ps"], answer: { hang: true } },
        ]);
        await waitFor(() => service.status(hostId).state === "offline");
        await waitFor(() =>
          fake
            .calls()
            .slice(beforeCheck)
            .some((call) => call.argv[0] === "volume" && call.argv[1] === "inspect"),
        );
        clock.advance(READ_TIME_LIMIT_MS);
        await waitFor(
          () =>
            service.status(hostId).state === "connecting" &&
            factsVersion(service.status(hostId)) === "5.1.0",
        );
        await waitFor(() =>
          fake
            .calls()
            .slice(beforeCheck)
            .some((call) => call.argv[0] === "ps"),
        );
        clock.advance(READ_TIME_LIMIT_MS);
        await waitFor(() => service.status(hostId).state === "online");
        expect(statusVersion(service.status(hostId))).toBe("5.1.0");
      } finally {
        service.stopChecks();
      }
    } finally {
      await store.close();
    }
  } finally {
    fake.remove();
    await rm(directory, { recursive: true, force: true });
  }
});

test("HST-46: a host without an answer does not delay another host", async () => {
  const clock = new TestClock(1000);
  let hostAStarts = 0;
  const hostBStarts: number[] = [];
  const loopA = startCheckLoop({
    clock,
    examine: async () => onlineStatus(),
    check: () => {
      hostAStarts += 1;
      return new Promise<HostStatus>(() => {});
    },
    onStatus: () => {},
  });
  const loopB = startCheckLoop({
    clock,
    examine: async () => onlineStatus(),
    check: async () => {
      hostBStarts.push(clock.now());
      return onlineStatus();
    },
    onStatus: () => {},
  });
  try {
    await waitFor(() => hostAStarts === 1 && hostBStarts.length === 1);
    for (let index = 1; index < 5; index += 1) {
      clock.advance(CHECK_INTERVAL_MS);
      await waitFor(() => hostBStarts.length === index + 1);
    }
    expect(hostBStarts.length).toBe(5);
    expect(hostBStarts[0]).toBe(1000);
    for (let index = 1; index < hostBStarts.length; index += 1) {
      expect((hostBStarts[index] ?? 0) - (hostBStarts[index - 1] ?? 0)).toBe(45000);
    }
  } finally {
    loopA.stop();
    loopB.stop();
  }
});
