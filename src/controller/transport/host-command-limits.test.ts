import { afterEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { TestClock } from "../../testing/test-clock";
import { KILL_DELAY_MS, runHostCommand } from "./host-command";

const directories: string[] = [];
const processes = new Set<number>();

async function makeTempDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-host-command-limits-"));
  directories.push(directory);
  return directory;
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

async function waitForProcessEnd(pid: number): Promise<void> {
  while (isProcessAlive(pid)) {
    await new Promise<void>((resolve) => setImmediate(resolve));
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
  await waitForProcessEnd(pid);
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

afterEach(async () => {
  for (const pid of processes) {
    await stopProcess(pid);
  }
  processes.clear();
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

test("ENG-3 TRN-50: a command that reaches its time limit is stopped", async () => {
  const directory = await makeTempDirectory();
  const pidFile = join(directory, "pid");
  const clock = new TestClock(0);
  let settled = false;

  const resultPromise = runHostCommand(
    { kind: "local" },
    {
      argv: ["sh", "-c", 'echo $$ > "$1"; exec sleep 1000', "sh", pidFile],
      timeLimitMs: 60000,
    },
    clock,
  ).then((result) => {
    settled = true;
    return result;
  });

  const pid = trackProcess(Number(await waitForLine(pidFile)));

  clock.advance(59999);
  await flushEvents();
  expect(settled).toBe(false);

  clock.advance(1);
  const result = await resultPromise;

  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("timeout");
  }
  expect(isProcessAlive(pid)).toBe(false);

  const inheritedPidFile = join(directory, "inherited-parent-pid");
  const childPidFile = join(directory, "inherited-child-pid");
  const inheritedClock = new TestClock(0);
  let inheritedSettled = false;
  const inheritedPromise = runHostCommand(
    { kind: "local" },
    {
      argv: [
        "sh",
        "-c",
        'echo $$ > "$1"; sleep 5 & echo $! > "$2"; echo inherited-error >&2; exit 0',
        "sh",
        inheritedPidFile,
        childPidFile,
      ],
      timeLimitMs: 60000,
    },
    inheritedClock,
  ).then((result) => {
    inheritedSettled = true;
    return result;
  });

  const parentPid = trackProcess(Number(await waitForLine(inheritedPidFile)));
  const childPid = trackProcess(Number(await waitForLine(childPidFile)));
  await waitForProcessEnd(parentPid);
  await flushEvents();
  expect(inheritedSettled).toBe(false);

  inheritedClock.advance(59999);
  await flushEvents();
  expect(inheritedSettled).toBe(false);

  inheritedClock.advance(1);
  const inheritedResult = await inheritedPromise;
  expect(inheritedResult.kind).toBe("unknown");
  if (inheritedResult.kind === "unknown") {
    expect(inheritedResult.cause).toBe("timeout");
    expect(inheritedResult.externalText).toContain("inherited-error");
  }
  expect(isProcessAlive(childPid)).toBe(true);
});

test("ENG-32 TRN-23: a cancelled command is stopped", async () => {
  const directory = await makeTempDirectory();
  const pidFile = join(directory, "pid");
  const controller = new AbortController();
  const clock = new TestClock(0);

  const resultPromise = runHostCommand(
    { kind: "local" },
    {
      argv: ["sh", "-c", 'echo $$ > "$1"; exec sleep 1000', "sh", pidFile],
      timeLimitMs: null,
      signal: controller.signal,
    },
    clock,
  );

  const pid = trackProcess(Number(await waitForLine(pidFile)));
  expect(isProcessAlive(pid)).toBe(true);

  controller.abort();
  const result = await resultPromise;

  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("interrupted");
  }
  expect(isProcessAlive(pid)).toBe(false);

  const inheritedPidFile = join(directory, "abort-parent-pid");
  const childPidFile = join(directory, "abort-child-pid");
  const inheritedController = new AbortController();
  const inheritedPromise = runHostCommand(
    { kind: "local" },
    {
      argv: [
        "sh",
        "-c",
        'echo $$ > "$1"; sleep 5 & echo $! > "$2"; echo cancel-error >&2; exit 0',
        "sh",
        inheritedPidFile,
        childPidFile,
      ],
      timeLimitMs: null,
      signal: inheritedController.signal,
    },
    new TestClock(0),
  );

  const inheritedParentPid = trackProcess(Number(await waitForLine(inheritedPidFile)));
  const inheritedChildPid = trackProcess(Number(await waitForLine(childPidFile)));
  await waitForProcessEnd(inheritedParentPid);
  await flushEvents();

  inheritedController.abort();
  const inheritedResult = await inheritedPromise;
  expect(inheritedResult.kind).toBe("unknown");
  if (inheritedResult.kind === "unknown") {
    expect(inheritedResult.cause).toBe("interrupted");
    expect(inheritedResult.externalText).toContain("cancel-error");
  }
  expect(isProcessAlive(inheritedChildPid)).toBe(true);

  const touchedFile = join(directory, "touched");
  const alreadyAborted = new AbortController();
  alreadyAborted.abort();
  const cancelledBeforeStart = await runHostCommand(
    { kind: "local" },
    {
      argv: ["touch", touchedFile],
      timeLimitMs: null,
      signal: alreadyAborted.signal,
    },
    new TestClock(0),
  );

  expect(cancelledBeforeStart.kind).toBe("unknown");
  if (cancelledBeforeStart.kind === "unknown") {
    expect(cancelledBeforeStart.cause).toBe("interrupted");
    expect(cancelledBeforeStart.externalText).toBe("");
  }
  let fileExists = true;
  try {
    await readFile(touchedFile);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
    fileExists = false;
  }
  expect(fileExists).toBe(false);
});

test("TRN-24: a process that ignores SIGTERM is killed after 1.5 seconds", async () => {
  const directory = await makeTempDirectory();
  const pidFile = join(directory, "pid");
  const clock = new TestClock(0);
  let settled = false;

  const resultPromise = runHostCommand(
    { kind: "local" },
    {
      argv: [
        "sh",
        "-c",
        "trap '' TERM; echo $$ > \"$1\"; echo ready; while :; do sleep 1; done",
        "sh",
        pidFile,
      ],
      timeLimitMs: 60000,
    },
    clock,
  ).then((result) => {
    settled = true;
    return result;
  });

  const pid = trackProcess(Number(await waitForLine(pidFile)));

  clock.advance(60000);
  await flushEvents();
  expect(settled).toBe(false);
  expect(isProcessAlive(pid)).toBe(true);

  clock.advance(1499);
  await flushEvents();
  expect(settled).toBe(false);
  expect(isProcessAlive(pid)).toBe(true);

  clock.advance(1);
  const result = await resultPromise;

  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("timeout");
  }
  expect(isProcessAlive(pid)).toBe(false);
});

test("TRN-25: the caller does not wait for the output after SIGKILL", async () => {
  const directory = await makeTempDirectory();
  const pidFile = join(directory, "pid");
  const sleepPidFile = join(directory, "sleep-pid");
  const clock = new TestClock(0);

  const resultPromise = runHostCommand(
    { kind: "local" },
    {
      argv: [
        "sh",
        "-c",
        'trap \'\' TERM; echo $$ > "$1"; sleep 5 & echo $! > "$2"; echo ready; while :; do sleep 1; done',
        "sh",
        pidFile,
        sleepPidFile,
      ],
      timeLimitMs: 60000,
    },
    clock,
  );

  const pid = trackProcess(Number(await waitForLine(pidFile)));
  const sleepPid = trackProcess(Number(await waitForLine(sleepPidFile)));
  expect(isProcessAlive(pid)).toBe(true);
  expect(isProcessAlive(sleepPid)).toBe(true);

  clock.advance(60000);
  await flushEvents();

  // This measures the real time after SIGKILL; the command timers use TestClock.
  const killStarted = systemClock.now();
  clock.advance(KILL_DELAY_MS);
  const result = await resultPromise;
  const elapsedMs = systemClock.now() - killStarted;

  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("timeout");
  }
  expect(elapsedMs).toBeLessThan(1000);
  expect(isProcessAlive(pid)).toBe(false);
  expect(isProcessAlive(sleepPid)).toBe(true);
});

test("TRN-24: a different kill delay applies to one command", async () => {
  const directory = await makeTempDirectory();
  const pidFile = join(directory, "pid");
  const clock = new TestClock(0);
  let settled = false;

  const resultPromise = runHostCommand(
    { kind: "local" },
    {
      argv: [
        "sh",
        "-c",
        "trap '' TERM; echo $$ > \"$1\"; echo ready; while :; do sleep 1; done",
        "sh",
        pidFile,
      ],
      timeLimitMs: 1000,
      killDelayMs: 100,
    },
    clock,
  ).then((result) => {
    settled = true;
    return result;
  });

  const pid = trackProcess(Number(await waitForLine(pidFile)));

  clock.advance(1000);
  await flushEvents();
  expect(settled).toBe(false);

  clock.advance(99);
  await flushEvents();
  expect(settled).toBe(false);
  expect(isProcessAlive(pid)).toBe(true);

  clock.advance(1);
  const result = await resultPromise;

  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("timeout");
  }
  expect(isProcessAlive(pid)).toBe(false);
});
