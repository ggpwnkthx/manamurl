import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { TEST_KIND } from "../../testing/test-kind";
import { openStore } from "./store";

const childScript = join(import.meta.dir, "../../testing/store-child.ts");

function spawnStoreChild(stateDirectory: string, ...args: string[]) {
  return Bun.spawn({
    cmd: ["bun", childScript, stateDirectory, ...args],
    stdout: "pipe",
    stderr: "pipe",
  });
}

type StoreChild = ReturnType<typeof spawnStoreChild>;

const createdDirectories: string[] = [];
const spawnedChildren: StoreChild[] = [];

async function makeStateDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-store-"));
  createdDirectories.push(directory);
  return directory;
}

function startHold(stateDirectory: string): StoreChild {
  const child = spawnStoreChild(stateDirectory, "hold");
  spawnedChildren.push(child);
  return child;
}

async function readLine(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      const line = text.trim();
      if (line !== "") {
        return line;
      }
      return new Promise<string>(() => {});
    }
    text += decoder.decode(value, { stream: true });
    const newline = text.indexOf("\n");
    if (newline !== -1) {
      return text.slice(0, newline).trim();
    }
  }
}

function firstOutput(child: StoreChild): Promise<string> {
  return Promise.race([readLine(child.stdout), readLine(child.stderr)]);
}

afterEach(async () => {
  for (const child of spawnedChildren.splice(0)) {
    child.kill("SIGKILL");
    await child.exited;
  }
  for (const directory of createdDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

// These tests start child processes of the build tree. The limit is for a machine under load, not a measurement.
const CHILD_TEST_LIMIT_MS = 30000;

test(
  "STO-25: of two processes only one reads records",
  async () => {
    const stateDirectory = await makeStateDirectory();
    const first = startHold(stateDirectory);
    const second = startHold(stateDirectory);
    const [firstLine, secondLine] = await Promise.all([firstOutput(first), firstOutput(second)]);
    const entries = [
      { child: first, line: firstLine },
      { child: second, line: secondLine },
    ];
    const opened = entries.find((entry) => entry.line.startsWith("open "));
    const refused = entries.find((entry) => entry.line.startsWith("locked: "));
    if (opened === undefined || refused === undefined) {
      throw new Error(
        `expected one open and one locked line, got ${JSON.stringify([firstLine, secondLine])}`,
      );
    }
    expect(opened.line).toMatch(/^open \d+$/);
    expect(await refused.child.exited).toBe(1);
  },
  CHILD_TEST_LIMIT_MS,
);

test(
  "STO-26: the second process names the first",
  async () => {
    const stateDirectory = await makeStateDirectory();
    const child = startHold(stateDirectory);
    const line = await firstOutput(child);
    const match = /^open (\d+)$/.exec(line);
    if (match === null) {
      throw new Error(`expected an open line, got ${line}`);
    }
    const pid = Number(match[1]);
    const result = await openStore({
      stateDirectory,
      kinds: [TEST_KIND],
      clock: systemClock,
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("locked");
      expect(result.message).toBe(`The store is in use by process ${pid}.`);
    }
    if (result.kind === "success") {
      await result.value.close();
    }
    child.kill("SIGKILL");
    await child.exited;
  },
  CHILD_TEST_LIMIT_MS,
);

test(
  "STO-27: a killed process leaves the store free",
  async () => {
    const stateDirectory = await makeStateDirectory();
    const child = startHold(stateDirectory);
    const line = await firstOutput(child);
    expect(line).toMatch(/^open \d+$/);
    child.kill("SIGKILL");
    await child.exited;
    const result = await openStore({
      stateDirectory,
      kinds: [TEST_KIND],
      clock: systemClock,
    });
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      await result.value.close();
    }
  },
  CHILD_TEST_LIMIT_MS,
);

test(
  "STO-25: two processes that start at the same moment give one open store",
  async () => {
    // 20 rounds, 5 at the same time: the time of the test is that of 4 rounds, not of 20.
    const oneRound = async (round: number): Promise<void> => {
      const stateDirectory = await makeStateDirectory();
      const first = startHold(stateDirectory);
      const second = startHold(stateDirectory);
      try {
        const lines = await Promise.all([firstOutput(first), firstOutput(second)]);
        const opened = lines.filter((line) => line.startsWith("open "));
        const locked = lines.filter((line) => line.startsWith("locked: "));
        if (opened.length !== 1 || locked.length !== 1) {
          throw new Error(
            `round ${round + 1}: expected one open and one locked line, got ${JSON.stringify(lines)}`,
          );
        }
        expect(opened[0]).toMatch(/^open \d+$/);
        const refused = lines[0]?.startsWith("locked: ") ? first : second;
        expect(await refused.exited).toBe(1);
      } finally {
        first.kill("SIGKILL");
        second.kill("SIGKILL");
        await Promise.all([first.exited, second.exited]);
      }
    };
    for (let batch = 0; batch < 4; batch++) {
      await Promise.all([0, 1, 2, 3, 4].map((index) => oneRound(batch * 5 + index)));
    }
  },
  CHILD_TEST_LIMIT_MS,
);

test("STO-25: a second open in the same process is refused", async () => {
  const stateDirectory = await makeStateDirectory();
  const first = await openStore({
    stateDirectory,
    kinds: [TEST_KIND],
    clock: systemClock,
  });
  expect(first.kind).toBe("success");
  const second = await openStore({
    stateDirectory,
    kinds: [TEST_KIND],
    clock: systemClock,
  });
  expect(second.kind).toBe("failure");
  if (second.kind === "failure") {
    expect(second.reason).toBe("locked");
  }
  if (second.kind === "success") {
    await second.value.close();
  }
  if (first.kind === "success") {
    await first.value.close();
  }
});
