import { Database } from "bun:sqlite";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore, type Store } from "../../src/controller/store/store";
import { systemClock } from "../../src/shared/clock";
import { TEST_KIND } from "../../src/testing/test-kind";

const root = join(import.meta.dir, "..", "..");
const childPath = join(root, "src", "testing", "store-child.ts");

type Child = ReturnType<typeof Bun.spawn>;

type StepResult =
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly message: string };

const children: Child[] = [];

function startChild(arguments_: string[]): Child {
  const child = Bun.spawn([process.execPath, childPath, ...arguments_], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  children.push(child);
  return child;
}

function outputStream(value: unknown): ReadableStream<Uint8Array> {
  if (value instanceof ReadableStream) {
    return value;
  }
  throw new Error("child output is not a stream");
}

async function endChild(child: Child): Promise<void> {
  if (child.exitCode === null) {
    child.kill();
  }
  await child.exited;
}

function failure(message: string): StepResult {
  return { ok: false, message };
}

function pass(text: string): StepResult {
  return { ok: true, text };
}

async function runChild(
  stateDirectory: string,
  action: string,
  parameter: string,
): Promise<{
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}> {
  const child = startChild([stateDirectory, action, parameter]);
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(outputStream(child.stdout)).text(),
    new Response(outputStream(child.stderr)).text(),
  ]);
  return { exitCode, stdout, stderr };
}

async function readFirstLine(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) {
        return text.split("\n")[0] ?? text;
      }
      text += decoder.decode(next.value, { stream: true });
      const lineEnd = text.indexOf("\n");
      if (lineEnd >= 0) {
        return text.slice(0, lineEnd);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function open(stateDirectory: string): ReturnType<typeof openStore> {
  return openStore({ stateDirectory, kinds: [TEST_KIND], clock: systemClock });
}

async function step1(base: string): Promise<StepResult> {
  const stateDirectory = join(base, "step1");
  mkdirSync(stateDirectory, { recursive: true });
  const write = await runChild(stateDirectory, "write", "5");
  if (write.exitCode !== 0) {
    return failure(`the write child exited with ${write.exitCode}: ${write.stderr.trim()}`);
  }
  const opened = await open(stateDirectory);
  if (opened.kind === "failure") {
    return failure(`openStore failed: ${opened.reason}: ${opened.message}`);
  }
  if (opened.kind === "unknown") {
    return failure(`openStore is unknown: ${opened.cause}: ${opened.message}`);
  }
  const store = opened.value;
  try {
    const count = store.list(TEST_KIND).length;
    if (count !== 5) {
      return failure(`expected 5 records, got ${count}`);
    }
    return pass(`${count} records`);
  } finally {
    await store.close();
  }
}

async function step2(base: string): Promise<StepResult> {
  const stateDirectory = join(base, "step2");
  mkdirSync(stateDirectory, { recursive: true });
  const change = startChild([stateDirectory, "change", "2"]);
  await Promise.all([
    change.exited,
    new Response(outputStream(change.stdout)).text(),
    new Response(outputStream(change.stderr)).text(),
  ]);
  const opened = await open(stateDirectory);
  if (opened.kind === "failure") {
    return failure(`openStore failed: ${opened.reason}: ${opened.message}`);
  }
  if (opened.kind === "unknown") {
    return failure(`openStore is unknown: ${opened.cause}: ${opened.message}`);
  }
  const store = opened.value;
  try {
    const records = store.list(TEST_KIND);
    if (records.length !== 3) {
      return failure(`expected 3 records, got ${records.length}`);
    }
    const texts = records.map((record) => record.value.text).join(" ");
    if (texts !== "old old old") {
      return failure(`expected old old old, got ${texts}`);
    }
    return pass(texts);
  } finally {
    await store.close();
  }
}

async function step3(base: string): Promise<StepResult> {
  const stateDirectory = join(base, "step3");
  mkdirSync(stateDirectory, { recursive: true });
  const hold = startChild([stateDirectory, "hold"]);
  const line = await readFirstLine(outputStream(hold.stdout));
  if (!line.startsWith("open ")) {
    return failure(`the hold child printed: ${line}`);
  }
  const opened = await open(stateDirectory);
  if (opened.kind !== "failure") {
    if (opened.kind === "success") {
      await opened.value.close();
    }
    return failure(`expected a locked failure, got ${opened.kind}`);
  }
  if (opened.reason !== "locked") {
    return failure(`expected locked, got ${opened.reason}: ${opened.message}`);
  }
  if (!opened.message.includes(String(hold.pid))) {
    return failure(`the message does not name the hold process: ${opened.message}`);
  }
  await endChild(hold);
  return pass(opened.message);
}

function insertBadRecord(stateDirectory: string): void {
  const database = new Database(join(stateDirectory, "store.db"));
  try {
    database
      .query("INSERT INTO records(kind, key, value, revision) VALUES (?, ?, ?, ?)")
      .run("nope", '["b"]', "{}", 3);
  } finally {
    database.close();
  }
}

async function step4(base: string): Promise<StepResult> {
  const stateDirectory = join(base, "step4");
  mkdirSync(stateDirectory, { recursive: true });
  const firstOpen = await open(stateDirectory);
  if (firstOpen.kind === "failure") {
    return failure(`openStore failed: ${firstOpen.reason}: ${firstOpen.message}`);
  }
  if (firstOpen.kind === "unknown") {
    return failure(`openStore is unknown: ${firstOpen.cause}: ${firstOpen.message}`);
  }
  const store = firstOpen.value;
  try {
    const firstPut = await store.put(TEST_KIND, { id: "a", text: "alpha", count: 1 });
    if (firstPut.kind !== "success") {
      return failure(`put a failed: ${firstPut.message}`);
    }
    const secondPut = await store.put(TEST_KIND, { id: "b", text: "beta", count: 2 });
    if (secondPut.kind !== "success") {
      return failure(`put b failed: ${secondPut.message}`);
    }
  } finally {
    await store.close();
  }
  insertBadRecord(stateDirectory);
  const reopened = await open(stateDirectory);
  if (reopened.kind === "failure") {
    return failure(`openStore failed: ${reopened.reason}: ${reopened.message}`);
  }
  if (reopened.kind === "unknown") {
    return failure(`openStore is unknown: ${reopened.cause}: ${reopened.message}`);
  }
  const reopenedStore: Store = reopened.value;
  try {
    const badText = JSON.stringify(reopenedStore.badRecords());
    const expected = JSON.stringify([
      { kind: "nope", parts: ["b"], key: '["b"]', cause: "the kind is not known" },
    ]);
    if (badText !== expected) {
      return failure(`expected ${expected}, got ${badText}`);
    }
    return pass(badText);
  } finally {
    await reopenedStore.close();
  }
}

function setSchemaVersion(stateDirectory: string, version: string): number {
  const database = new Database(join(stateDirectory, "store.db"));
  try {
    const changes = database
      .query("UPDATE meta SET value = ? WHERE name = 'schema_version'")
      .run(version).changes;
    return changes;
  } finally {
    database.close();
  }
}

async function step5(base: string): Promise<StepResult> {
  const stateDirectory = join(base, "step5");
  mkdirSync(stateDirectory, { recursive: true });
  const makeStore = await open(stateDirectory);
  if (makeStore.kind !== "success") {
    return failure(`could not make the store: ${makeStore.kind}`);
  }
  await makeStore.value.close();
  const changes = setSchemaVersion(stateDirectory, "99");
  if (changes !== 1) {
    return failure(`expected one schema version row, changed ${changes}`);
  }
  const opened = await open(stateDirectory);
  if (opened.kind !== "failure") {
    if (opened.kind === "success") {
      await opened.value.close();
    }
    return failure(`expected a newer_schema failure, got ${opened.kind}`);
  }
  if (opened.reason !== "newer_schema") {
    return failure(`expected newer_schema, got ${opened.reason}: ${opened.message}`);
  }
  if (!opened.message.includes("99")) {
    return failure(`the message does not name schema version 99: ${opened.message}`);
  }
  return pass(opened.message);
}

function fail(step: number, message: string): number {
  console.error(`STEP ${step} FAILED: ${message}`);
  return 1;
}

async function main(): Promise<number> {
  const temporaryRoot = mkdtempSync(join(tmpdir(), "manamurl-demo-m0-s2-"));
  try {
    const steps: ((base: string) => Promise<StepResult>)[] = [step1, step2, step3, step4, step5];
    for (const [index, step] of steps.entries()) {
      const number = index + 1;
      const result = await step(temporaryRoot);
      if (!result.ok) {
        return fail(number, result.message);
      }
      console.log(`STEP ${number} OK: ${result.text}`);
    }
    console.log("M0-S2 DEMO PASSED");
    return 0;
  } finally {
    for (const child of children) {
      await endChild(child);
    }
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
}

process.exit(await main());
