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
const EXAMINATION_TIME_LIMIT_MS = 30000; // HST-20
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
      const versionRule = {
        match: ["version"],
        answer: { stdout: JSON.stringify({ Version: "5.4.0" }) },
      };
      fake.setRules([versionRule, { match: ["ps"], answer: { hang: true } }]);
      const statuses: HostStatus[] = [];
      let latest: HostStatus = { state: "connecting", containers: notKnown("Starting") };
      let nextRulesSet = false;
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
          // The loop starts the next check only after onStatus returns.
          if (status.state === "online" && !nextRulesSet) {
            nextRulesSet = true;
            fake.setRules([versionRule, { match: ["ps"], answer: { stdout: "" } }]);
          }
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
      const serviceDeps = {
        store,
        records,
        clock,
        ids,
        accessOf: () =>
          success({
            route: { kind: "local" as const },
            programs: { podman: engine, docker: { ...engine, kind: "docker" as const } },
            clock,
            ids,
          }),
        countWorkspaces: () => 0,
        canRead: () => true,
        reconcile: async () => {},
      };
      const service = createHostService(serviceDeps);
      fake.setRules(normalRules("5.0.0"));
      service.startChecks();
      try {
        await waitFor(() => statusVersion(service.status(hostId)) === "5.0.0");
        expect(service.status(hostId).lastGoodCheck).toBe(1000);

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
          { match: ["info"], answer: { hang: true } },
          { match: ["volume", "inspect", "manamurl-host"], answer: { hang: true } },
          { match: ["version"], answer: { hang: true } },
          { match: ["ps"], answer: { hang: true } },
        ]);
        await waitFor(() => {
          const status = service.status(hostId);
          return status.state === "offline" && status.cause === "Time limit";
        });
        const offlineAfterCheck = service.status(hostId);
        expect(offlineAfterCheck.lastGoodCheck).toBe(1000);
        expect(offlineAfterCheck.facts).toBeUndefined();
        expect(offlineAfterCheck.containers.known).toBe(false);
        await waitFor(() =>
          fake
            .calls()
            .slice(beforeCheck)
            .some((call) => call.argv[0] === "info"),
        );
        clock.advance(EXAMINATION_TIME_LIMIT_MS);
        await waitFor(() => service.status(hostId) !== offlineAfterCheck);
        const firstFailedExamination = service.status(hostId);
        expect(firstFailedExamination.state).toBe("offline");
        expect(firstFailedExamination.lastGoodCheck).toBe(1000);
        expect(firstFailedExamination.facts).toBeUndefined();
        expect(firstFailedExamination.containers.known).toBe(false);

        const beforeRepeated = fake.calls().length;
        clock.advance(CHECK_INTERVAL_MS - EXAMINATION_TIME_LIMIT_MS);
        await waitFor(() =>
          fake
            .calls()
            .slice(beforeRepeated)
            .some((call) => call.argv[0] === "info"),
        );
        clock.advance(EXAMINATION_TIME_LIMIT_MS);
        await waitFor(() => service.status(hostId) !== firstFailedExamination);
        const secondFailedExamination = service.status(hostId);
        expect(secondFailedExamination.state).toBe("offline");
        expect(secondFailedExamination.lastGoodCheck).toBe(1000);
        expect(secondFailedExamination.facts).toBeUndefined();
        expect(secondFailedExamination.containers.known).toBe(false);

        fake.setRules([
          { match: ["info"], answer: { stdout: podmanInfo("5.1.0") } },
          { match: ["volume", "inspect", "manamurl-host"], answer: { hang: true } },
          { match: ["version"], answer: { stdout: JSON.stringify({ Version: "5.1.0" }) } },
          { match: ["ps"], answer: { hang: true } },
        ]);
        const beforeRecovery = fake.calls().length;
        clock.advance(CHECK_INTERVAL_MS - EXAMINATION_TIME_LIMIT_MS);
        await waitFor(() =>
          fake
            .calls()
            .slice(beforeRecovery)
            .some((call) => call.argv[0] === "volume" && call.argv[1] === "inspect"),
        );
        expect(service.status(hostId).state).toBe("offline");
        expect(service.status(hostId).lastGoodCheck).toBe(1000);
        expect(service.status(hostId).facts).toBeUndefined();

        clock.advance(READ_TIME_LIMIT_MS);
        await waitFor(
          () =>
            service.status(hostId).state === "connecting" &&
            factsVersion(service.status(hostId)) === "5.1.0",
        );
        expect(service.status(hostId).lastGoodCheck).toBe(1000);

        await waitFor(() =>
          fake
            .calls()
            .slice(beforeRecovery)
            .some((call) => call.argv[0] === "ps"),
        );
        fake.setRules(normalRules("5.1.0"));
        clock.advance(READ_TIME_LIMIT_MS);
        await waitFor(() => {
          const status = service.status(hostId);
          return (
            status.state === "online" &&
            statusVersion(status) === "5.1.0" &&
            status.lastGoodCheck === clock.now()
          );
        });
        const onlineAgain = service.status(hostId);
        expect(statusVersion(onlineAgain)).toBe("5.1.0");
        const storedGood = onlineAgain.lastGoodCheck;
        expect(storedGood).toBe(clock.now());
        const stored = records.get(hostId);
        expect(stored.found).toBe(true);
        if (!stored.found) {
          return;
        }
        expect(stored.item.lastGoodCheck).toBe(storedGood);

        service.stopChecks();
        const restarted = createHostService(serviceDeps);
        try {
          const freshStatus = restarted.status(hostId);
          expect(freshStatus.state).toBe("connecting");
          expect(freshStatus.lastGoodCheck).toBe(storedGood);
          expect(freshStatus.facts).toBeUndefined();

          fake.setRules([
            { match: ["info"], answer: { stderr: "engine failed", exitCode: 1 } },
            { match: ["volume", "inspect", "manamurl-host"], answer: { hang: true } },
            { match: ["version"], answer: { hang: true } },
            { match: ["ps"], answer: { hang: true } },
          ]);
          restarted.startChecks();
          await waitFor(() => restarted.status(hostId).state === "offline");
          const restartedOffline = restarted.status(hostId);
          expect(restartedOffline.lastGoodCheck).toBe(storedGood);
          expect(restartedOffline.facts).toBeUndefined();
          expect(restartedOffline.containers.known).toBe(false);
          restarted.stopChecks();

          fake.setRules(normalRules("5.1.0"));
          restarted.startChecks();
          await waitFor(
            () =>
              restarted.status(hostId).state === "online" &&
              statusVersion(restarted.status(hostId)) === "5.1.0",
          );
          const beforeDeleteCalls = fake.calls().length;
          const removed = await records.remove(hostId);
          expect(removed.kind).toBe("success");
          clock.advance(CHECK_INTERVAL_MS);
          await waitFor(() => restarted.status(hostId).state === "connecting");
          expect(fake.calls().length).toBe(beforeDeleteCalls);
          const afterDelete = restarted.status(hostId);
          expect(afterDelete.facts).toBeUndefined();
          expect(afterDelete.lastGoodCheck).toBeUndefined();
          expect(afterDelete.containers.known).toBe(false);
        } finally {
          restarted.stopChecks();
        }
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
