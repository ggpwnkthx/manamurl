import { afterEach, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { notKnown } from "../../shared/known";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { openStore } from "../store/store";
import type { HostRoute } from "../transport/host-command";
import { checkHost } from "./host-check";
import { openHostRecords } from "./host-records";
import { readLoad } from "./load";

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    if (cleanup !== undefined) {
      await cleanup();
    }
  }
});

const DISPATCHER = `case "$1" in
  *processor_load*)
    if [ -n "$LOAD_LOG" ]; then printf 'load\\n' >> "$LOAD_LOG"; fi
    printf '%s' "$LOAD_ANSWER"
    ;;
  *)
    eval "$1"
    ;;
esac`;

function loadCount(logPath: string): number {
  try {
    return readFileSync(logPath, "utf8")
      .split("\n")
      .filter((line) => line.length > 0).length;
  } catch {
    return 0;
  }
}

function printingRoute(answer: string): HostRoute {
  return {
    kind: "shell",
    prefix: ["sh", "-c", 'printf "%s" "$LOAD_ANSWER"', "sh"],
    env: { LOAD_ANSWER: answer },
  };
}

test("HST-41: each check of an online host reads the load again", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-load-"));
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
  const fake = await makeFakeEngine("podman");
  const logPath = join(directory, "load.log");
  cleanups.push(async () => {
    fake.remove();
    await store.close();
    await rm(directory, { recursive: true, force: true });
  });

  const records = openHostRecords(store, new SequenceIdSource());
  const added = await records.add({
    name: "Load host",
    logins: false,
    maxWorkspaces: 20,
  });
  if (added.kind !== "success") {
    throw new Error(`the host was not added: ${added.kind}`);
  }
  const hostId = added.value.id;
  const engineWithAnswer = (answer: string) => ({
    kind: "podman" as const,
    program: fake.program,
    route: {
      kind: "shell" as const,
      prefix: ["sh", "-c", DISPATCHER, "sh"],
      env: { LOAD_LOG: logPath, LOAD_ANSWER: answer },
    },
    clock,
  });
  const deps = {
    records,
    clock,
    reconcile: async () => {},
    starts: () => ({ inProgress: 0, failedInLastHour: 0 }),
  };

  fake.setRules([
    { match: ["version"], answer: { stdout: '{"Version":"5.4.0"}\n' } },
    { match: ["ps"], answer: { stdout: "" } },
  ]);
  const status = { state: "online" as const, containers: notKnown("old") };
  const first = await checkHost(
    deps,
    hostId,
    engineWithAnswer("processor_load=0.10\nfree_memory_bytes=1000000\nfree_volume_bytes=2000000\n"),
    status,
  );
  clock.advance(45000);
  const second = await checkHost(
    deps,
    hostId,
    engineWithAnswer("processor_load=0.90\nfree_memory_bytes=2000000\nfree_volume_bytes=3000000\n"),
    first,
  );

  if (first.load === undefined || second.load === undefined) {
    throw new Error("a check of an online host did not give a load");
  }
  expect(first.load.processorLoad.known).toBe(true);
  expect(second.load.processorLoad.known).toBe(true);
  expect(first.load.freeMemoryBytes.known).toBe(true);
  expect(second.load.freeMemoryBytes.known).toBe(true);
  if (
    first.load.processorLoad.known &&
    second.load.processorLoad.known &&
    first.load.freeMemoryBytes.known &&
    second.load.freeMemoryBytes.known
  ) {
    expect(second.load.processorLoad.value).not.toBe(first.load.processorLoad.value);
    expect(second.load.freeMemoryBytes.value).not.toBe(first.load.freeMemoryBytes.value);
    expect(second.load.processorLoad.at - first.load.processorLoad.at).toBe(45000);
    expect(second.load.freeMemoryBytes.at - first.load.freeMemoryBytes.at).toBe(45000);
  }
  expect(loadCount(logPath)).toBe(2);

  fake.setRules([{ match: ["version"], answer: { stdout: "not json" } }]);
  const offline = await checkHost(deps, hostId, engineWithAnswer("processor_load=0.50\n"), second);
  expect(offline.state).toBe("offline");
  expect(loadCount(logPath)).toBe(2);
});

test("HST-41: a value that is absent is not known and the others stay", async () => {
  const clock = new TestClock(100);
  const load = await readLoad(
    printingRoute("processor_load=0.5\nfree_volume_bytes=2048000\n"),
    clock,
    { known: true, value: "/volumes", at: 100 },
    { inProgress: 4, failedInLastHour: 5 },
  );

  expect(load.processorLoad).toEqual({ known: true, value: 0.5, at: 100 });
  expect(load.freeMemoryBytes).toEqual({
    known: false,
    cause: "the host did not give free_memory_bytes",
  });
  expect(load.freeVolumeBytes).toEqual({ known: true, value: 2048000, at: 100 });
  expect(load.startsInProgress).toBe(4);
  expect(load.failedStarts).toBe(5);
});

test("ENG-30: a load that was not read is not zero", async () => {
  const clock = new TestClock(0);
  const pending = readLoad(
    { kind: "shell", prefix: ["sh", "-c", "exec sleep 1000", "sh"] },
    clock,
    { known: true, value: "/volumes", at: 0 },
    { inProgress: 1, failedInLastHour: 2 },
  );
  clock.advance(25000);
  const load = await pending;

  for (const value of [load.processorLoad, load.freeMemoryBytes, load.freeVolumeBytes]) {
    expect(value.known).toBe(false);
    expect("value" in value).toBe(false);
    if (!value.known) {
      expect(value.cause).toBe("Time limit");
    }
  }
  expect(load.startsInProgress).toBe(1);
  expect(load.failedStarts).toBe(2);
});
