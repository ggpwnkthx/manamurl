import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { failure } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { createProblems, type Problem } from "../diagnostics/problems";
import { openStore } from "../store/store";
import { CHECK_INTERVAL_MS } from "./check-loop";
import { openHostRecords } from "./host-records";
import {
  createHostService,
  type HostService,
  type HostServiceDeps,
  localAccess,
} from "./host-service";
import type { EnginePrograms } from "./select-engine";

const MARK = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const PODMAN_INFO = JSON.stringify({
  version: { Version: "5.2.0" },
  host: {
    security: {
      rootless: true,
      seccompEnabled: true,
      apparmorEnabled: true,
      selinuxEnabled: true,
    },
    serviceIsRemote: false,
  },
  store: { volumePath: "/var/lib/containers/storage/volumes" },
});
const MARK_VOLUME = JSON.stringify([
  {
    Name: "manamurl-host",
    Labels: { "manamurl.managed": "1", "manamurl.host": MARK },
  },
]);

const cleanup: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  while (cleanup.length > 0) {
    const step = cleanup.pop();
    if (step !== undefined) {
      await step();
    }
  }
});

async function waitFor(condition: () => boolean): Promise<void> {
  const deadline = systemClock.now() + 10000;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error("Timed out waiting for condition");
    }
    await new Promise<void>((resolve) => systemClock.after(1, resolve));
  }
}

type Fixture = {
  clock: TestClock;
  service: HostService;
  hostId: string;
  problems: ReturnType<typeof createProblems>;
  events: { kind: "raised" | "changed" | "ended"; problem: Problem }[];
  setOffline(offline: boolean): void;
};

async function openFixture(runningWorkspaces: number): Promise<Fixture> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-offline-notice-"));
  const clock = new TestClock(1000);
  const ids = new SequenceIdSource();
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock,
  });
  expect(opened.kind).toBe("success");
  if (opened.kind !== "success") {
    throw new Error(`the store did not open: ${opened.message}`);
  }
  const store = opened.value;
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  cleanup.push(async () => {
    podman.remove();
    docker.remove();
    await store.close();
    await rm(directory, { recursive: true, force: true });
  });
  podman.setRules([
    { match: ["info"], answer: { stdout: PODMAN_INFO } },
    { match: ["volume", "inspect"], answer: { stdout: MARK_VOLUME } },
    { match: ["version"], answer: { stdout: JSON.stringify({ Version: "5.2.0" }) } },
    { match: ["ps"], answer: { stdout: "" } },
  ]);
  const route = { kind: "local" as const };
  const programs: EnginePrograms = {
    podman: { kind: "podman", program: podman.program, route, clock },
    docker: { kind: "docker", program: docker.program, route, clock },
  };
  const records = openHostRecords(store, ids);
  const added = await records.add({
    name: "build",
    engine: "podman",
    logins: false,
    maxWorkspaces: 20,
  });
  expect(added.kind).toBe("success");
  if (added.kind !== "success") {
    throw new Error("host was not added");
  }
  const problems = createProblems(clock);
  const events: Fixture["events"] = [];
  problems.onChange((event) => events.push(event));
  const onlineAccess = localAccess(programs, clock, ids);
  let offline = false;
  const accessOf: HostServiceDeps["accessOf"] = (host) =>
    offline ? failure("not_supported", "Time limit") : onlineAccess(host);
  const service = createHostService({
    store,
    records,
    clock,
    ids,
    accessOf,
    countWorkspaces: () => 0,
    canRead: () => true,
    reconcile: async () => {},
    problems,
    countRunning: () => runningWorkspaces,
  });
  cleanup.push(() => {
    service.stopChecks();
  });
  return {
    clock,
    service,
    hostId: added.value.id,
    problems,
    events,
    setOffline(value: boolean): void {
      offline = value;
    },
  };
}

async function becomeOnline(fixture: Fixture): Promise<void> {
  fixture.service.startChecks();
  await waitFor(() => {
    const status = fixture.service.status(fixture.hostId);
    return status.state === "online" && status.lastGoodCheck !== undefined;
  });
}

async function nextCheckOffline(fixture: Fixture): Promise<void> {
  const before = fixture.service.status(fixture.hostId);
  fixture.clock.advance(CHECK_INTERVAL_MS);
  await waitFor(
    () =>
      fixture.service.status(fixture.hostId).state === "offline" &&
      fixture.service.status(fixture.hostId) !== before,
  );
}

test("HST-47: a host that goes offline gives one message", async () => {
  const fixture = await openFixture(1);
  await becomeOnline(fixture);
  fixture.setOffline(true);
  for (let count = 0; count < 4; count++) {
    await nextCheckOffline(fixture);
  }

  expect(fixture.events).toHaveLength(1);
  expect(fixture.events[0]?.kind).toBe("raised");
  expect(fixture.events[0]?.problem.error.cause).toBe("Time limit");
  expect(fixture.events[0]?.problem.error.what).toContain("build");
});

test("HST-47: a host that comes back and goes away again gives a second message", async () => {
  const fixture = await openFixture(1);
  await becomeOnline(fixture);
  const key = `host-offline:${fixture.hostId}`;
  fixture.setOffline(true);
  await nextCheckOffline(fixture);

  fixture.setOffline(false);
  fixture.clock.advance(CHECK_INTERVAL_MS);
  await waitFor(() => fixture.service.status(fixture.hostId).state === "online");
  await waitFor(() => fixture.problems.present().length === 0);

  fixture.setOffline(true);
  await nextCheckOffline(fixture);

  expect(fixture.events.map((event) => event.kind)).toEqual(["raised", "ended", "raised"]);
  for (const event of fixture.events) {
    expect(event.problem.key).toBe(key);
  }
});

test("HST-47: a host without a running workspace gives no message", async () => {
  const fixture = await openFixture(0);
  await becomeOnline(fixture);
  fixture.setOffline(true);
  await nextCheckOffline(fixture);

  expect(fixture.problems.present()).toEqual([]);
});
