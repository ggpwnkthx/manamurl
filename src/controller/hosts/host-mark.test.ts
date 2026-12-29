import { expect, test } from "bun:test";
import { watch } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { IdSource } from "../../shared/id-source";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { ENGINE_TEXTS } from "../../testing/fake-engine/texts";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import { openStore, type Store } from "../store/store";
import { examineHost, type HostAccess } from "./examination";
import { HOST_MARK_LABEL, HOST_MARK_VOLUME, readOrMakeHostMark } from "./host-mark";
import { type HostRecords, openHostRecords } from "./host-records";
import type { EnginePrograms } from "./select-engine";

class CountingIdSource implements IdSource {
  private next = 0;

  randomId(length: number): string {
    return Array.from(this.randomBytes(length), (byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, length);
  }

  randomBytes(count: number): Uint8Array {
    const bytes = new Uint8Array(count);
    for (let index = 0; index < count; index += 1) {
      bytes[index] = index;
    }
    bytes[0] = this.next;
    this.next += 1;
    return bytes;
  }
}

function waitForCalls(engine: FakeEngine, count: number): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (): void => {
      if (done) {
        return;
      }
      done = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      watcher.close();
      resolvePromise();
    };
    const watcher = watch(dirname(engine.program), () => {
      if (engine.calls().length >= count) {
        finish();
      }
    });
    timer = setTimeout(() => {
      if (done) {
        return;
      }
      done = true;
      watcher.close();
      reject(new Error(`The fake engine did not record ${count} calls.`));
    }, 5000);
    if (engine.calls().length >= count) {
      finish();
    }
  });
}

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
  return mkdtemp(join(tmpdir(), "manamurl-host-mark-"));
}

async function addHost(records: HostRecords, name: string): Promise<string> {
  const added = await records.add({
    name,
    logins: true,
    maxWorkspaces: 20,
    engine: "podman",
  });
  if (added.kind !== "success") {
    const detail = added.kind === "failure" ? added.reason : added.cause;
    throw new Error(`host was not added: ${added.kind} ${detail}`);
  }
  return added.value.id;
}

function podmanInfo(): string {
  return JSON.stringify({
    version: { Version: "5.4.0" },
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

const DOCKER_INFO = JSON.stringify({
  ServerVersion: "28.0.1",
  SecurityOptions: ["name=seccomp,profile=builtin"],
  DockerRootDir: "/var/lib/docker",
});

function engineAccess(
  engine: FakeEngine,
  kind: "podman" | "docker",
  clock: TestClock,
): EngineAccess {
  return {
    kind,
    program: engine.program,
    route: { kind: "local" },
    clock,
  };
}

function programsFor(podman: FakeEngine, docker: FakeEngine, clock: TestClock): EnginePrograms {
  return {
    podman: engineAccess(podman, "podman", clock),
    docker: engineAccess(docker, "docker", clock),
  };
}

function inspectFound(value: string): string {
  return JSON.stringify([
    {
      Name: HOST_MARK_VOLUME,
      Labels: {
        "manamurl.managed": "1",
        [HOST_MARK_LABEL]: value,
      },
    },
  ]);
}

function hexOf(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function createdMark(calls: readonly { argv: string[]; stdin: string }[]): string | undefined {
  for (const call of calls) {
    if (call.argv[0] !== "volume" || call.argv[1] !== "create") {
      continue;
    }
    for (const argument of call.argv) {
      if (argument.startsWith(`${HOST_MARK_LABEL}=`)) {
        return argument.slice(HOST_MARK_LABEL.length + 1);
      }
    }
  }
  return undefined;
}

test("HST-51: an examination makes the mark one time", async () => {
  const directory = await makeDirectory();
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    const store = await openTestStore(directory);
    try {
      const records = openHostRecords(store, new SequenceIdSource());
      const hostId = await addHost(records, "first");
      const clock = new TestClock(100);
      const ids = new SequenceIdSource();
      const madeValue = hexOf(ids.randomBytes(16));
      docker.setRules([{ match: ["info"], answer: { stdout: DOCKER_INFO, exitCode: 0 } }]);
      podman.setRules([
        { match: ["info"], answer: { stdout: podmanInfo(), exitCode: 0 } },
        {
          match: ["volume", "inspect", HOST_MARK_VOLUME],
          times: 1,
          answer: { stderr: ENGINE_TEXTS.podman.volume, exitCode: 125 },
        },
        {
          match: ["volume", "create"],
          answer: { stdout: `${HOST_MARK_VOLUME}\n`, exitCode: 0 },
        },
        {
          match: ["volume", "inspect", HOST_MARK_VOLUME],
          answer: { stdout: inspectFound(madeValue), exitCode: 0 },
        },
      ]);
      const access: HostAccess = {
        route: { kind: "local" },
        programs: programsFor(podman, docker, clock),
        clock,
        ids,
      };

      const first = await examineHost(access, records, hostId);
      expect(first.kind).toBe("success");
      if (first.kind === "success") {
        expect(first.value.mark).toEqual({ known: true, value: madeValue, at: 100 });
      }
      const firstCalls = podman.calls();
      const createCalls = firstCalls.filter(
        (call) => call.argv[0] === "volume" && call.argv[1] === "create",
      );
      expect(createCalls).toHaveLength(1);
      const labelValue = createdMark(firstCalls);
      expect(labelValue).toMatch(/^[0-9a-f]{32}$/);
      expect(labelValue).toBe(madeValue);

      const second = await examineHost(access, records, hostId);
      expect(second.kind).toBe("success");
      if (second.kind === "success") {
        expect(second.value.mark).toEqual({ known: true, value: madeValue, at: 100 });
      }
      const allCalls = podman.calls();
      const createsAfter = allCalls.filter(
        (call) => call.argv[0] === "volume" && call.argv[1] === "create",
      );
      expect(createsAfter).toHaveLength(1);
    } finally {
      await store.close();
    }
  } finally {
    podman.remove();
    docker.remove();
    await rm(directory, { recursive: true, force: true });
  }
});

test("HST-51: the value of the engine wins", async () => {
  const podman = await makeFakeEngine("podman");
  try {
    const clock = new TestClock(100);
    const ids = new SequenceIdSource();
    const madeValue = hexOf(ids.randomBytes(16));
    const engineValue = "abcdef0123456789abcdef0123456789";
    expect(engineValue).not.toBe(madeValue);
    podman.setRules([
      {
        match: ["volume", "inspect", HOST_MARK_VOLUME],
        times: 1,
        answer: { stderr: ENGINE_TEXTS.podman.volume, exitCode: 125 },
      },
      {
        match: ["volume", "create"],
        answer: { stdout: `${HOST_MARK_VOLUME}\n`, exitCode: 0 },
      },
      {
        match: ["volume", "inspect", HOST_MARK_VOLUME],
        answer: { stdout: inspectFound(engineValue), exitCode: 0 },
      },
    ]);

    const result = await readOrMakeHostMark(engineAccess(podman, "podman", clock), ids);

    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value).toBe(engineValue);
    }
    expect(createdMark(podman.calls())).toBe(madeValue);
  } finally {
    podman.remove();
  }
});

test("HST-52: a second name for one engine is refused", async () => {
  const directory = await makeDirectory();
  const firstEngine = await makeFakeEngine("podman");
  const secondEngine = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    const store = await openTestStore(directory);
    try {
      const records = openHostRecords(store, new CountingIdSource());
      const firstId = await addHost(records, "first");
      const secondId = await addHost(records, "second");
      const clock = new TestClock(100);
      const mark = "0123456789abcdef0123456789abcdef";
      firstEngine.setRules([
        { match: ["info"], answer: { stdout: podmanInfo(), exitCode: 0 } },
        {
          match: ["volume", "inspect", HOST_MARK_VOLUME],
          times: 1,
          answer: { stderr: ENGINE_TEXTS.podman.volume, exitCode: 125 },
        },
        {
          match: ["volume", "create"],
          answer: { stdout: `${HOST_MARK_VOLUME}\n`, exitCode: 0 },
        },
        {
          match: ["volume", "inspect", HOST_MARK_VOLUME],
          answer: { stdout: inspectFound(mark), exitCode: 0 },
        },
      ]);
      secondEngine.setRules([
        { match: ["info"], answer: { stdout: podmanInfo(), exitCode: 0 } },
        {
          match: ["volume", "inspect", HOST_MARK_VOLUME],
          answer: { stdout: inspectFound(mark), exitCode: 0 },
        },
      ]);
      const firstAccess: HostAccess = {
        route: { kind: "local" },
        programs: programsFor(firstEngine, docker, clock),
        clock,
        ids: new SequenceIdSource(),
      };
      const first = await examineHost(firstAccess, records, firstId);
      expect(first.kind).toBe("success");

      const secondAccess: HostAccess = {
        route: { kind: "local" },
        programs: programsFor(secondEngine, docker, clock),
        clock,
        ids: new SequenceIdSource(),
      };
      const second = await examineHost(secondAccess, records, secondId);
      expect(second.kind).toBe("failure");
      if (second.kind === "failure") {
        expect(second.reason).toBe("same_engine");
        expect(second.message).toBe('the host "first" has the same engine');
      }
      const firstRecord = records.get(firstId);
      expect(firstRecord.found).toBe(true);
      if (firstRecord.found) {
        expect(firstRecord.item.mark).toBe(mark);
      }
      const secondRecord = records.get(secondId);
      expect(secondRecord.found).toBe(true);
      if (secondRecord.found) {
        expect(secondRecord.item.mark).toBeUndefined();
      }
    } finally {
      await store.close();
    }
  } finally {
    firstEngine.remove();
    secondEngine.remove();
    docker.remove();
    await rm(directory, { recursive: true, force: true });
  }
});

test("HST-18: a failed read of the mark makes no volume", async () => {
  const directory = await makeDirectory();
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    const store = await openTestStore(directory);
    try {
      const records = openHostRecords(store, new SequenceIdSource());
      const hostId = await addHost(records, "slow-mark");
      const clock = new TestClock(100);
      podman.setRules([
        { match: ["info"], answer: { stdout: podmanInfo(), exitCode: 0 } },
        { match: ["volume", "inspect", HOST_MARK_VOLUME], answer: { hang: true } },
      ]);
      const access: HostAccess = {
        route: { kind: "local" },
        programs: programsFor(podman, docker, clock),
        clock,
        ids: new SequenceIdSource(),
      };

      const promise = examineHost(access, records, hostId);
      await waitForCalls(podman, 2);
      clock.advance(60000);
      const result = await promise;

      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        expect(result.value.mark.known).toBe(false);
        if (!result.value.mark.known) {
          expect(result.value.mark.cause).toBe("Time limit");
        }
      }
      const calls = podman.calls();
      expect(calls.some((call) => call.argv[0] === "volume" && call.argv[1] === "create")).toBe(
        false,
      );
    } finally {
      await store.close();
    }
  } finally {
    podman.remove();
    docker.remove();
    await rm(directory, { recursive: true, force: true });
  }
});
