import { afterEach, expect, test } from "bun:test";
import { type FileHandle, mkdtemp, open, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TestClock } from "../../testing/test-clock";
import { GIT_TRANSFER_IDLE_LIMIT_MS, runHostCommand } from "./host-command";

type OutputChunk = { text: string; stream: "stdout" | "stderr" };

const directories: string[] = [];
const handles: FileHandle[] = [];
const processes = new Set<number>();

async function makeTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-idle-limit-"));
  directories.push(directory);
  return directory;
}

async function makeFifo(directory: string, name: string): Promise<string> {
  const path = join(directory, name);
  const result = Bun.spawnSync(["mkfifo", path]);
  if (result.exitCode !== 0) {
    throw new Error(`mkfifo failed with exit code ${result.exitCode}`);
  }
  return path;
}

function trackProcess(pid: number): number {
  processes.add(pid);
  return pid;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") {
      return false;
    }
    if (error instanceof Error && "code" in error && error.code === "EPERM") {
      return true;
    }
    throw error;
  }
}

async function stopProcess(pid: number): Promise<void> {
  if (!isProcessAlive(pid)) {
    return;
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) {
      throw error;
    }
  }
  while (isProcessAlive(pid)) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

async function waitForLine(path: string): Promise<string> {
  for (;;) {
    try {
      const text = await readFile(path, "utf8");
      const line = text.split("\n")[0]?.trim() ?? "";
      if (line !== "") {
        return line;
      }
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
        throw error;
      }
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

async function flushEvents(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

function createOutputQueue(): {
  onOutput: (chunk: Uint8Array, stream: "stdout" | "stderr") => void;
  nextOutput: () => Promise<OutputChunk>;
} {
  const pending: OutputChunk[] = [];
  const waiting: Array<(chunk: OutputChunk) => void> = [];
  return {
    onOutput(chunk, stream) {
      const item = { text: new TextDecoder().decode(chunk), stream };
      const resolve = waiting.shift();
      if (resolve !== undefined) {
        resolve(item);
      } else {
        pending.push(item);
      }
    },
    nextOutput() {
      const item = pending.shift();
      if (item !== undefined) {
        return Promise.resolve(item);
      }
      return new Promise<OutputChunk>((resolve) => {
        waiting.push(resolve);
      });
    },
  };
}

afterEach(async () => {
  for (const handle of handles.splice(0)) {
    await handle.close().catch(() => undefined);
  }
  for (const pid of processes) {
    await stopProcess(pid);
  }
  processes.clear();
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

test("TRN-22: a transfer with output each 2 minutes continues", async () => {
  const directory = await makeTempDirectory();
  const fifo = await makeFifo(directory, "transfer");
  const clock = new TestClock(0);
  const outputs = createOutputQueue();
  const controller = new AbortController();
  let settled = false;

  const resultPromise = runHostCommand(
    { kind: "local" },
    {
      argv: ["sh", "-c", 'exec cat < "$1"', "sh", fifo],
      timeLimitMs: null,
      idleLimitMs: GIT_TRANSFER_IDLE_LIMIT_MS,
      signal: controller.signal,
      onOutput: outputs.onOutput,
    },
    clock,
  ).then((result) => {
    settled = true;
    return result;
  });

  const writer = await open(fifo, "w");
  handles.push(writer);

  for (let index = 0; index < 5; index++) {
    clock.advance(120000);
    const outputPromise = outputs.nextOutput();
    await writer.write(`line ${index}\n`);
    const output = await outputPromise;
    expect(output.text).toContain(`line ${index}`);
    expect(output.stream).toBe("stdout");
  }

  await flushEvents();
  expect(clock.now()).toBe(600000);
  expect(settled).toBe(false);

  controller.abort();
  await resultPromise;
});

test("TRN-22: a transfer without output stops after 3 minutes", async () => {
  const directory = await makeTempDirectory();
  const fifo = await makeFifo(directory, "transfer");
  const pidFile = join(directory, "pid");
  const clock = new TestClock(0);
  const outputs = createOutputQueue();
  let settled = false;

  expect(GIT_TRANSFER_IDLE_LIMIT_MS).toBe(180000);

  const resultPromise = runHostCommand(
    { kind: "local" },
    {
      argv: ["sh", "-c", 'echo $$ > "$1"; exec cat < "$2"', "sh", pidFile, fifo],
      timeLimitMs: null,
      idleLimitMs: GIT_TRANSFER_IDLE_LIMIT_MS,
      onOutput: outputs.onOutput,
    },
    clock,
  ).then((result) => {
    settled = true;
    return result;
  });

  const pid = trackProcess(Number(await waitForLine(pidFile)));
  const writer = await open(fifo, "w");
  handles.push(writer);
  const outputPromise = outputs.nextOutput();
  await writer.write("line\n");
  await outputPromise;

  clock.advance(179999);
  await flushEvents();
  expect(settled).toBe(false);

  clock.advance(1);
  const result = await resultPromise;
  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("timeout");
  }
  expect(isProcessAlive(pid)).toBe(false);
});

test("TRN-22: output on standard error also counts", async () => {
  const directory = await makeTempDirectory();
  const fifo = await makeFifo(directory, "transfer");
  const clock = new TestClock(0);
  const outputs = createOutputQueue();
  const controller = new AbortController();
  let settled = false;

  const resultPromise = runHostCommand(
    { kind: "local" },
    {
      argv: ["sh", "-c", 'exec cat < "$1" >&2', "sh", fifo],
      timeLimitMs: null,
      idleLimitMs: GIT_TRANSFER_IDLE_LIMIT_MS,
      signal: controller.signal,
      onOutput: outputs.onOutput,
    },
    clock,
  ).then((result) => {
    settled = true;
    return result;
  });

  const writer = await open(fifo, "w");
  handles.push(writer);

  for (let index = 0; index < 5; index++) {
    clock.advance(120000);
    const outputPromise = outputs.nextOutput();
    await writer.write(`line ${index}\n`);
    const output = await outputPromise;
    expect(output.text).toContain(`line ${index}`);
    expect(output.stream).toBe("stderr");
  }

  await flushEvents();
  expect(clock.now()).toBe(600000);
  expect(settled).toBe(false);

  controller.abort();
  await resultPromise;
});
