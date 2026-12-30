import { expect, test } from "bun:test";
import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../shared/clock";
import { failure, success } from "../shared/outcome";
import { newOperationId } from "../shared/records/identifiers";
import { realEnvironment } from "../testing/isolation";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { openOperationRecord } from "./operation-record";

const CHILD_PATH = join(import.meta.dir, "../testing/fixtures/supervisor/operation-child.ts");
const CHILD_METHOD = "test.change";
const CHILD_PARAMS = { value: 1 };
const START = systemClock.now();
const DAY_MS = 24 * 60 * 60 * 1000;

async function startChild(path: string, id: string, action: "begin" | "end") {
  const child = Bun.spawn([process.execPath, CHILD_PATH, path, id, action], {
    env: { ...process.env, ...realEnvironment },
    stdout: "pipe",
    stderr: "pipe",
  });
  const reader = child.stdout.getReader();
  const decoder = new TextDecoder();
  let output = "";
  let isReady = false;
  try {
    while (!isReady) {
      const chunk = await reader.read();
      if (chunk.done) {
        const exitCode = await child.exited;
        const stderr = await new Response(child.stderr).text();
        throw new Error(
          `The operation child ended with code ${exitCode} before it printed ready. Stderr: ${stderr}`,
        );
      }
      output += decoder.decode(chunk.value, { stream: true });
      isReady = output.split("\n").some((line) => line.trim() === "ready");
    }
  } catch (error) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
      await child.exited;
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
  return child;
}

async function killChild(child: Awaited<ReturnType<typeof startChild>>): Promise<void> {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
  }
  await child.exited;
}

function openOrThrow(path: string, clock: TestClock) {
  const opened = openOperationRecord(path, clock);
  if (opened.kind !== "success") {
    throw new Error(`openOperationRecord failed: ${opened.message}`);
  }
  return opened.value;
}

test("LNK-16: the intention is on the disk before the change", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-operation-record-"));
  const path = join(directory, "operations.sqlite");
  const clock = new TestClock(START);
  const id = newOperationId(new SequenceIdSource(), clock);
  let child: Awaited<ReturnType<typeof startChild>> | undefined;
  try {
    child = await startChild(path, id, "begin");
    await killChild(child);
    const record = openOrThrow(path, clock);
    try {
      const seen = record.begin(id, CHILD_METHOD, CHILD_PARAMS);
      expect(seen).toEqual(success({ seen: "open" }));
    } finally {
      record.close();
    }
  } finally {
    if (child !== undefined) {
      await killChild(child);
    }
    rmSync(directory, { recursive: true, force: true });
  }
});

test("LNK-16: the result is on the disk after the change", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-operation-record-"));
  const path = join(directory, "operations.sqlite");
  const clock = new TestClock(START);
  const id = newOperationId(new SequenceIdSource(), clock);
  let child: Awaited<ReturnType<typeof startChild>> | undefined;
  try {
    child = await startChild(path, id, "end");
    await killChild(child);
    const record = openOrThrow(path, clock);
    try {
      const seen = record.begin(id, CHILD_METHOD, CHILD_PARAMS);
      expect(seen).toEqual(success({ seen: "ended", ended: { ok: true, result: 7 } }));
    } finally {
      record.close();
    }
  } finally {
    if (child !== undefined) {
      await killChild(child);
    }
    rmSync(directory, { recursive: true, force: true });
  }
});

test("LNK-19: an identifier with different data is refused", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-operation-record-"));
  const path = join(directory, "operations.sqlite");
  const clock = new TestClock(START);
  const ids = new SequenceIdSource();
  const id = newOperationId(ids, clock);
  try {
    const record = openOrThrow(path, clock);
    try {
      expect(record.begin(id, "fs.write", { a: 1, b: 2 })).toEqual(success({ seen: "new" }));
      expect(record.begin(id, "fs.write", { path: "/workspace/a.txt", a: 1, b: 2 })).toEqual(
        failure("different_data", "The operation identifier has different data."),
      );
      expect(record.begin(id, "fs.read", { a: 1, b: 2 })).toEqual(
        failure("different_data", "The operation identifier has different data."),
      );
      clock.advance(1);
      const secondId = newOperationId(ids, clock);
      expect(record.begin(secondId, "fs.write", { a: 1, b: 2 })).toEqual(success({ seen: "new" }));
      const reordered = record.begin(secondId, "fs.write", { b: 2, a: 1 });
      expect(reordered).toEqual(success({ seen: "open" }));
    } finally {
      record.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("LNK-16: a disk that refuses the write is a failure", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-operation-record-"));
  const path = join(directory, "operations.sqlite");
  const clock = new TestClock(START);
  const ids = new SequenceIdSource();
  try {
    const initial = openOrThrow(path, clock);
    try {
      const firstId = newOperationId(ids, clock);
      expect(initial.begin(firstId, "fs.write", {})).toEqual(success({ seen: "new" }));
    } finally {
      initial.close();
    }
    chmodSync(path, 0o400);
    const reopened = openOrThrow(path, clock);
    try {
      clock.advance(1);
      const nextId = newOperationId(ids, clock);
      const result = reopened.begin(nextId, "fs.write", {});
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("not_saved");
        expect(result.message).toBe("The operation record could not be saved.");
      }
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("LNK-19: an identifier of an earlier week is refused", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-operation-record-"));
  const path = join(directory, "operations.sqlite");
  const clock = new TestClock(START);
  const earlierClock = new TestClock(START - 8 * DAY_MS);
  const id = newOperationId(new SequenceIdSource(), earlierClock);
  try {
    const record = openOrThrow(path, clock);
    try {
      const result = record.begin(id, "fs.write", {});
      expect(result).toEqual(failure("bad_identifier", "The operation identifier is too old."));
    } finally {
      record.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
