import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Known, known, notKnown } from "../../shared/known";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import type { EngineFacts } from "./engine-facts";
import { engineIsOldEnough, examineHost, type HostAccess } from "./examination";
import { type HostRecords, openHostRecords } from "./host-records";
import type { EnginePrograms } from "./select-engine";

async function openTestStore(directory: string): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock: new TestClock(1_000),
  });
  if (opened.kind !== "success") {
    throw new Error(`store did not open: ${opened.kind}`);
  }
  return opened.value;
}

async function makeDirectory(): Promise<string> {
  return mkdtemp(join(tmpdir(), "manamurl-examination-"));
}

async function addHost(records: HostRecords, name: string, engine?: "podman" | "docker") {
  const added = await records.add({
    name,
    logins: true,
    maxWorkspaces: 20,
    ...(engine === undefined ? {} : { engine }),
  });
  if (added.kind !== "success") {
    throw new Error(`host was not added: ${added.kind}`);
  }
  return added.value.id;
}

function programsFor(podman: FakeEngine, docker: FakeEngine, clock: TestClock): EnginePrograms {
  const route = { kind: "local" as const };
  return {
    podman: { kind: "podman", program: podman.program, route, clock },
    docker: { kind: "docker", program: docker.program, route, clock },
  };
}

function podmanInfo(rootless: boolean): string {
  return JSON.stringify({
    version: { Version: "5.4.0" },
    host: {
      security: {
        rootless,
        seccompEnabled: true,
        apparmorEnabled: false,
        selinuxEnabled: false,
      },
      serviceIsRemote: false,
    },
    store: { volumePath: "/var/lib/containers/storage" },
  });
}

const DOCKER_INFO = JSON.stringify({
  ServerVersion: "28.0.1",
  SecurityOptions: ["name=seccomp,profile=builtin"],
  DockerRootDir: "/var/lib/docker",
});

function configurePodman(engine: FakeEngine, rootless: boolean): void {
  engine.setRules([{ match: ["info"], answer: { stdout: podmanInfo(rootless), exitCode: 0 } }]);
}

function configureDocker(engine: FakeEngine): void {
  engine.setRules([{ match: ["info"], answer: { stdout: DOCKER_INFO, exitCode: 0 } }]);
}

function configureFailure(engine: FakeEngine, stderr: string): void {
  engine.setRules([{ match: ["info"], answer: { stderr, exitCode: 1 } }]);
}

function interposingRecords(records: HostRecords, beforeUpdate: () => Promise<void>): HostRecords {
  return {
    list: () => records.list(),
    get: (id) => records.get(id),
    add: (record) => records.add(record),
    update: async (id, change, options) => {
      await beforeUpdate();
      return await records.update(id, change, options);
    },
    remove: (id) => records.remove(id),
  };
}

test("HST-12: the first good examination stores the engine", async () => {
  const directory = await makeDirectory();
  const failedDirectory = await makeDirectory();
  const raceDirectory = await makeDirectory();
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    const store = await openTestStore(directory);
    try {
      const records = openHostRecords(store, new SequenceIdSource());
      const hostId = await addHost(records, "first");
      const clock = new TestClock(100);
      configurePodman(podman, true);
      configureDocker(docker);
      const access: HostAccess = {
        route: { kind: "local" },
        programs: programsFor(podman, docker, clock),
        clock,
        ids: new SequenceIdSource(),
      };

      const result = await examineHost(access, records, hostId);
      expect(result.kind).toBe("success");
      const first = records.get(hostId);
      expect(first.found).toBe(true);
      if (first.found) {
        expect(first.item.engine).toBe("podman");
      }
    } finally {
      await store.close();
    }

    const failedStore = await openTestStore(failedDirectory);
    try {
      const records = openHostRecords(failedStore, new SequenceIdSource());
      const hostId = await addHost(records, "second");
      const clock = new TestClock(100);
      configureFailure(podman, "engine unavailable");
      configureFailure(docker, "engine unavailable");
      const access: HostAccess = {
        route: { kind: "local" },
        programs: programsFor(podman, docker, clock),
        clock,
        ids: new SequenceIdSource(),
      };
      const failed = await examineHost(access, records, hostId);
      expect(failed.kind).not.toBe("success");
      const second = records.get(hostId);
      expect(second.found).toBe(true);
      if (second.found) {
        expect(second.item.engine).toBeUndefined();
      }
    } finally {
      await failedStore.close();
    }

    const raceStore = await openTestStore(raceDirectory);
    try {
      const records = openHostRecords(raceStore, new SequenceIdSource());
      const hostId = await addHost(records, "race");
      const clock = new TestClock(100);
      configurePodman(podman, true);
      configureDocker(docker);
      const access: HostAccess = {
        route: { kind: "local" },
        programs: programsFor(podman, docker, clock),
        clock,
        ids: new SequenceIdSource(),
      };
      const dockerCallsBefore = docker.calls().length;
      const interposed = interposingRecords(records, async () => {
        const stored = await records.update(hostId, (old) => ({ ...old, engine: "docker" }));
        expect(stored.kind).toBe("success");
      });

      const result = await examineHost(access, interposed, hostId);
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        expect(result.value.engine.kind).toBe("docker");
      }
      const race = records.get(hostId);
      expect(race.found).toBe(true);
      if (race.found) {
        expect(race.item.engine).toBe("docker");
      }
      expect(docker.calls().length).toBeGreaterThan(dockerCallsBefore);
    } finally {
      await raceStore.close();
    }
  } finally {
    podman.remove();
    docker.remove();
    await rm(directory, { recursive: true, force: true });
    await rm(failedDirectory, { recursive: true, force: true });
    await rm(raceDirectory, { recursive: true, force: true });
  }
});

test("HST-13: a stored engine is not replaced", async () => {
  const directory = await makeDirectory();
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    const store = await openTestStore(directory);
    try {
      const records = openHostRecords(store, new SequenceIdSource());
      const hostId = await addHost(records, "stored", "podman");
      const clock = new TestClock(100);
      configureFailure(podman, "Cannot connect to Podman");
      configureDocker(docker);
      const access: HostAccess = {
        route: { kind: "local" },
        programs: programsFor(podman, docker, clock),
        clock,
        ids: new SequenceIdSource(),
      };

      const result = await examineHost(access, records, hostId);
      expect(result.kind).toBe("unknown");
      if (result.kind === "unknown") {
        expect(result.cause).toBe("no_engine_service");
      }
      const record = records.get(hostId);
      expect(record.found).toBe(true);
      if (record.found) {
        expect(record.item.engine).toBe("podman");
      }
      expect(docker.calls()).toEqual([]);
    } finally {
      await store.close();
    }
  } finally {
    podman.remove();
    docker.remove();
    await rm(directory, { recursive: true, force: true });
  }
});

test("HST-17: an examination without system facts keeps the engine facts", async () => {
  const directory = await makeDirectory();
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    const store = await openTestStore(directory);
    try {
      const records = openHostRecords(store, new SequenceIdSource());
      const hostId = await addHost(records, "slow-system");
      const clock = new TestClock(100);
      configurePodman(podman, true);
      configureDocker(docker);
      const access: HostAccess = {
        route: { kind: "shell", prefix: ["sh", "-c", "exec sleep 1000", "sh"] },
        programs: programsFor(podman, docker, clock),
        clock,
        ids: new SequenceIdSource(),
      };

      const promise = examineHost(access, records, hostId);
      clock.advance(24999);
      await new Promise<void>((resolve) => setImmediate(resolve));
      clock.advance(1);
      const result = await promise;

      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        expect(result.value.engine.kind).toBe("podman");
        expect(result.value.engine.version.known).toBe(true);
        if (result.value.engine.version.known) {
          expect(result.value.engine.version.value).toBe("5.4.0");
        }
        for (const field of Object.values(result.value.system)) {
          expect(field).toEqual({ known: false, cause: "Time limit" });
        }
      }
    } finally {
      await store.close();
    }
  } finally {
    podman.remove();
    docker.remove();
    await rm(directory, { recursive: true, force: true });
  }
});

test("PRD-26: an engine below its minimum version is found", () => {
  function facts(kind: "podman" | "docker", version: Known<string>): EngineFacts {
    return {
      kind,
      version,
      rootless: notKnown("unused"),
      userNamespace: notKnown("unused"),
      seccomp: notKnown("unused"),
      apparmor: notKnown("unused"),
      selinux: notKnown("unused"),
      volumeLocation: notKnown("unused"),
      remoteClient: notKnown("unused"),
    };
  }

  expect(engineIsOldEnough(facts("podman", known("4.9.3", 100)))).toEqual({
    known: true,
    value: true,
    at: 100,
  });
  expect(engineIsOldEnough(facts("podman", known("5.0.0", 100)))).toEqual({
    known: true,
    value: true,
    at: 100,
  });
  expect(engineIsOldEnough(facts("podman", known("4.8.9", 100)))).toEqual({
    known: true,
    value: false,
    at: 100,
  });
  expect(engineIsOldEnough(facts("docker", known("27.0.4", 100)))).toEqual({
    known: true,
    value: false,
    at: 100,
  });
  expect(engineIsOldEnough(facts("podman", known("not a version", 100))).known).toBe(false);
  expect(engineIsOldEnough(facts("podman", notKnown("no version"))).known).toBe(false);
});
