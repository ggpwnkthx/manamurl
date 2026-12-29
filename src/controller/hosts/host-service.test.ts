import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IdSource } from "../../shared/id-source";
import { success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import type { HostRecord } from "../../shared/records/hosts";
import { makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import type { Store } from "../store/store";
import { openStore } from "../store/store";
import type { HostAccess } from "./examination";
import { ensureLocalHost, type HostRecords, openHostRecords } from "./host-records";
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

function uniqueIds(): IdSource {
  const sequence = new SequenceIdSource();
  let next = 1;
  return {
    randomId(length: number): string {
      return sequence.randomId(length);
    },
    randomBytes(count: number): Uint8Array {
      const bytes = new Uint8Array(count);
      bytes[0] = next;
      next += 1;
      return bytes;
    },
  };
}

type Fixture = {
  store: Store;
  records: HostRecords;
  clock: TestClock;
  ids: IdSource;
};

async function openFixture(): Promise<Fixture> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-host-service-"));
  const clock = new TestClock(1000);
  const ids = uniqueIds();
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
  cleanup.push(async () => {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  });
  return { store, records: openHostRecords(store, ids), clock, ids };
}

async function workingEngines(
  clock: TestClock,
  observe?: (argv: readonly string[], timeLimitMs: number | null) => void,
): Promise<EnginePrograms> {
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  cleanup.push(() => {
    podman.remove();
    docker.remove();
  });
  podman.setRules([
    { match: ["info"], answer: { stdout: PODMAN_INFO } },
    { match: ["volume", "inspect"], answer: { stdout: MARK_VOLUME } },
    { match: [], answer: { stdout: "", stderr: "unexpected", exitCode: 125 } },
  ]);
  const route = { kind: "local" as const };
  const podmanAccess: EnginePrograms["podman"] = {
    kind: "podman",
    program: podman.program,
    route,
    clock,
    ...(observe === undefined ? {} : { observe }),
  };
  return {
    podman: podmanAccess,
    docker: { kind: "docker", program: docker.program, route, clock },
  };
}

test("HST-7: the record is in the store before the first command", async () => {
  const fixture = await openFixture();
  const seenInFirstCall: string[][] = [];
  const programs = await workingEngines(fixture.clock, () => {
    if (seenInFirstCall.length === 0) {
      seenInFirstCall.push(fixture.records.list().map((host) => host.name));
    }
  });
  const route = { kind: "local" as const };
  const access: HostAccess = {
    route,
    programs,
    clock: fixture.clock,
    ids: fixture.ids,
  };
  const service = createHostService({
    records: fixture.records,
    clock: fixture.clock,
    ids: fixture.ids,
    accessOf: () => success(access),
    countWorkspaces: () => 0,
    canRead: () => true,
  });

  const added = await service.add({
    target: "a@build.example",
    name: "build",
    engine: "podman",
  });

  expect(added.kind).toBe("success");
  expect(seenInFirstCall).toHaveLength(1);
  expect(seenInFirstCall[0]).toContain("build");
});

test("HST-8: a host without a connection stays with its cause", async () => {
  const fixture = await openFixture();
  const route = {
    kind: "shell" as const,
    prefix: ["sh", "-c", "exit 255", "sh"],
  };
  const programs: EnginePrograms = {
    podman: { kind: "podman", program: "podman", route, clock: fixture.clock },
    docker: { kind: "docker", program: "docker", route, clock: fixture.clock },
  };
  const service = createHostService({
    records: fixture.records,
    clock: fixture.clock,
    ids: fixture.ids,
    accessOf: () => success({ route, programs, clock: fixture.clock, ids: fixture.ids }),
    countWorkspaces: () => 0,
    canRead: () => true,
  });

  const added = await service.add({ target: "a@build.example", name: "build" });

  expect(added.kind).toBe("success");
  if (added.kind !== "success") {
    return;
  }
  expect(fixture.records.list().map((host) => host.name)).toContain("build");
  expect(added.value.status.state).toBe("offline");
  expect(added.value.status.cause).toBe("No connection to the host");
  const status = service.status(added.value.host.id);
  expect(status.state).toBe("offline");
  expect(status.cause).toBe("No connection to the host");
});

test("HST-9: an unknown host key gives the command that shows it", async () => {
  const fixture = await openFixture();
  const route = {
    kind: "shell" as const,
    prefix: ["sh", "-c", "printf '%s' 'Host key verification failed.' >&2; exit 255", "sh"],
  };
  const programs: EnginePrograms = {
    podman: { kind: "podman", program: "podman", route, clock: fixture.clock },
    docker: { kind: "docker", program: "docker", route, clock: fixture.clock },
  };
  const service = createHostService({
    records: fixture.records,
    clock: fixture.clock,
    ids: fixture.ids,
    accessOf: () => success({ route, programs, clock: fixture.clock, ids: fixture.ids }),
    countWorkspaces: () => 0,
    canRead: () => true,
  });

  const added = await service.add({ target: "a@build.example", name: "build" });

  expect(added.kind).toBe("success");
  if (added.kind !== "success") {
    return;
  }
  expect(added.value.status.state).toBe("offline");
  expect(added.value.status.hint).toBe("ssh a@build.example");
});

test("HST-52: a second name for one engine leaves one host", async () => {
  const fixture = await openFixture();
  const programs = await workingEngines(fixture.clock);
  const route = { kind: "local" as const };
  const access: HostAccess = {
    route,
    programs,
    clock: fixture.clock,
    ids: fixture.ids,
  };
  const service = createHostService({
    records: fixture.records,
    clock: fixture.clock,
    ids: fixture.ids,
    accessOf: () => success(access),
    countWorkspaces: () => 0,
    canRead: () => true,
  });

  const first = await service.add({
    target: "a@first.example",
    name: "first",
    engine: "podman",
  });
  expect(first.kind).toBe("success");
  const second = await service.add({
    target: "a@second.example",
    name: "second",
    engine: "podman",
  });

  expect(second.kind).toBe("failure");
  if (second.kind !== "failure") {
    return;
  }
  expect(second.reason).toBe("same_engine");
  expect(second.message).toBe('the hosts "first" and "second" have the same engine');
  expect(fixture.records.list().map((host) => host.name)).toEqual(["first"]);
});

test("HST-15: a change of the engine is refused through the service", async () => {
  const fixture = await openFixture();
  const added = await fixture.records.add({
    name: "build",
    ssh: { target: "a@build.example" },
    engine: "podman",
    logins: false,
    maxWorkspaces: 20,
  });
  expect(added.kind).toBe("success");
  if (added.kind !== "success") {
    return;
  }
  const before = fixture.records.get(added.value.id);
  const service = createHostService({
    records: fixture.records,
    clock: fixture.clock,
    ids: fixture.ids,
    accessOf: localAccess(
      {
        podman: {
          kind: "podman",
          program: "podman",
          route: { kind: "local" },
          clock: fixture.clock,
        },
        docker: {
          kind: "docker",
          program: "docker",
          route: { kind: "local" },
          clock: fixture.clock,
        },
      },
      fixture.clock,
      fixture.ids,
    ),
    countWorkspaces: () => 1,
    canRead: () => true,
  });

  const changed = await service.change(added.value.id, { engine: "docker" });

  expect(changed.kind).toBe("failure");
  if (changed.kind !== "failure") {
    return;
  }
  expect(changed.reason).toBe("host_in_use");
  expect(fixture.records.get(added.value.id)).toEqual(before);
  await renameQueuedBehindExaminationKeepsSavedEngineAndMark();
});

async function renameQueuedBehindExaminationKeepsSavedEngineAndMark(): Promise<void> {
  const fixture = await openFixture();
  const added = await fixture.records.add({
    name: "build",
    ssh: { target: "a@build.example" },
    logins: false,
    maxWorkspaces: 20,
  });
  expect(added.kind).toBe("success");
  if (added.kind !== "success") {
    return;
  }
  const id = added.value.id;
  let interposed = false;
  const records: HostRecords = {
    list: () => fixture.records.list(),
    get: (hostId) => fixture.records.get(hostId),
    add: (record) => fixture.records.add(record),
    remove: (hostId) => fixture.records.remove(hostId),
    update: async (hostId, apply, options) => {
      if (!interposed) {
        interposed = true;
        const examination = await fixture.records.update(hostId, (old) => ({
          ...old,
          engine: "podman",
          mark: MARK,
        }));
        expect(examination.kind).toBe("success");
      }
      return fixture.records.update(hostId, apply, options);
    },
  };
  const service = createHostService({
    records,
    clock: fixture.clock,
    ids: fixture.ids,
    accessOf: localAccess(
      {
        podman: {
          kind: "podman",
          program: "podman",
          route: { kind: "local" },
          clock: fixture.clock,
        },
        docker: {
          kind: "docker",
          program: "docker",
          route: { kind: "local" },
          clock: fixture.clock,
        },
      },
      fixture.clock,
      fixture.ids,
    ),
    countWorkspaces: () => 0,
    canRead: () => true,
  });

  const renamed = await service.change(id, { name: "renamed" });
  expect(renamed.kind).toBe("success");
  if (renamed.kind === "success") {
    expect(renamed.value.name).toBe("renamed");
  }
  const stored = fixture.records.get(id);
  expect(stored.found).toBe(true);
  if (!stored.found) {
    return;
  }
  expect(stored.item.name).toBe("renamed");
  expect(stored.item.engine).toBe("podman");
  expect(stored.item.mark).toBe(MARK);

  const sameEngine = await service.change(id, { engine: "podman" });
  expect(sameEngine.kind).toBe("success");
  const afterSame = fixture.records.get(id);
  expect(afterSame.found).toBe(true);
  if (afterSame.found) {
    expect(afterSame.item.engine).toBe("podman");
    expect(afterSame.item.mark).toBe(MARK);
  }

  const otherEngine = await service.change(id, { engine: "docker" });
  expect(otherEngine.kind).toBe("success");
  const afterOther = fixture.records.get(id);
  expect(afterOther.found).toBe(true);
  if (afterOther.found) {
    expect(afterOther.item.engine).toBe("docker");
    expect(afterOther.item.mark).toBeUndefined();
  }
}

test("HST-7: host access uses a stored host", async () => {
  const fixture = await openFixture();
  const local = await ensureLocalHost(fixture.store);
  expect(local.kind).toBe("success");
  if (local.kind !== "success") {
    return;
  }
  const programs: EnginePrograms = {
    podman: { kind: "podman", program: "podman", route: { kind: "local" }, clock: fixture.clock },
    docker: { kind: "docker", program: "docker", route: { kind: "local" }, clock: fixture.clock },
  };
  const access: HostAccess = {
    route: { kind: "local" },
    programs,
    clock: fixture.clock,
    ids: fixture.ids,
  };
  const calls: HostRecord[] = [];
  const accessOf: HostServiceDeps["accessOf"] = (host) => {
    calls.push(host);
    return success(access);
  };
  const service = createHostService({
    records: fixture.records,
    clock: fixture.clock,
    ids: fixture.ids,
    accessOf,
    countWorkspaces: () => 0,
    canRead: () => true,
  });

  const got = service.access("local");
  expect(got.kind).toBe("success");
  if (got.kind === "success") {
    expect(got.value).toEqual(access);
  }
  expect(calls).toHaveLength(1);
  expect(calls[0]?.id).toBe("local");
  expect(calls[0]).toEqual(local.value);

  const absent = service.access("absent");
  expect(absent.kind).toBe("failure");
  if (absent.kind === "failure") {
    expect(absent.reason).toBe("not_found");
  }
  expect(calls).toHaveLength(1);
});

type LogoutCase = {
  rootless: boolean | undefined;
  ends: string;
  expectWarning: boolean;
};

function logoutPodmanInfo(rootless: boolean | undefined): string {
  return JSON.stringify({
    version: { Version: "5.4.0" },
    host: {
      security: {
        ...(rootless === undefined ? {} : { rootless }),
        seccompEnabled: true,
        apparmorEnabled: false,
        selinuxEnabled: false,
      },
      serviceIsRemote: false,
    },
    store: { volumePath: "/var/lib/containers/storage/volumes" },
  });
}

async function serviceWithLogoutFacts(
  one: LogoutCase,
): Promise<{ service: HostService; hostId: string }> {
  const fixture = await openFixture();
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  cleanup.push(() => {
    podman.remove();
    docker.remove();
  });
  podman.setRules([
    { match: ["info"], answer: { stdout: logoutPodmanInfo(one.rootless) } },
    { match: ["volume", "inspect"], answer: { stdout: MARK_VOLUME } },
  ]);
  const localRoute = { kind: "local" as const };
  const programs: EnginePrograms = {
    podman: {
      kind: "podman",
      program: podman.program,
      route: localRoute,
      clock: fixture.clock,
    },
    docker: {
      kind: "docker",
      program: docker.program,
      route: localRoute,
      clock: fixture.clock,
    },
  };
  const systemRoute = {
    kind: "shell" as const,
    prefix: ["sh", "-c", `printf 'ends_processes_at_logout=${one.ends}\\n'`, "sh"],
  };
  const service = createHostService({
    records: fixture.records,
    clock: fixture.clock,
    ids: fixture.ids,
    accessOf: () =>
      success({ route: systemRoute, programs, clock: fixture.clock, ids: fixture.ids }),
    countWorkspaces: () => 0,
    canRead: () => true,
  });
  const added = await service.add({
    target: "a@build.example",
    name: "build",
    engine: "podman",
  });
  expect(added.kind).toBe("success");
  if (added.kind !== "success") {
    throw new Error("host was not added");
  }
  return { service, hostId: added.value.host.id };
}

test("HST-22: a host that ends processes at logout has a warning with the repair", async () => {
  const cases: LogoutCase[] = [
    { rootless: true, ends: "yes", expectWarning: true },
    { rootless: true, ends: "no", expectWarning: false },
    { rootless: true, ends: "", expectWarning: false },
    { rootless: false, ends: "yes", expectWarning: false },
  ];
  for (const one of cases) {
    const { service, hostId } = await serviceWithLogoutFacts(one);
    const view = service.view(hostId);
    expect(view.kind).toBe("success");
    if (view.kind !== "success") {
      return;
    }
    const hasRepair = view.value.warnings.some((warning) =>
      warning.includes("loginctl enable-linger"),
    );
    expect(hasRepair).toBe(one.expectWarning);
    if (one.expectWarning) {
      expect(view.value.warnings).toContain(
        "Containers on build stop at logout. Run loginctl enable-linger a.",
      );
    }
  }
});
