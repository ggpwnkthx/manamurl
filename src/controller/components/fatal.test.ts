import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { LogEntry } from "../../shared/log/log-entry";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { startController } from "./start-controller";

const directories: string[] = [];
const script = resolve(import.meta.dir, "../../../scripts/dev/controller.ts");
const workspace = resolve(import.meta.dir, "../../..");

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-fatal-"));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

function parseLines(text: string): LogEntry[] {
  return text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as LogEntry);
}

async function runFatal(home: string): Promise<number> {
  const child = Bun.spawn({
    cmd: ["bun", script, "--fatal"],
    cwd: workspace,
    env: { ...process.env, MANAMURL_HOME: home },
    stdout: "ignore",
    stderr: "ignore",
  });
  return child.exited;
}

test("DGN-43: the last entry has the level error and the cause", async () => {
  const home = makeDirectory();
  const exitCode = await runFatal(home);
  expect(exitCode).toBe(1);

  const entries = parseLines(readFileSync(join(home, "state", "controller.log"), "utf8"));
  const last = entries.at(-1);
  expect(last).toBeDefined();
  expect(last?.event).toBe("controller.fatal");
  expect(last?.level).toBe("error");
  expect(last?.cause).toContain("test end");
});

test("DGN-44: the next start tells the time and the command once", async () => {
  const home = makeDirectory();
  const exitCode = await runFatal(home);
  expect(exitCode).toBe(1);

  const entries = parseLines(readFileSync(join(home, "state", "controller.log"), "utf8"));
  const fatalEntry = entries.findLast((entry) => entry.event === "controller.fatal");
  expect(fatalEntry).toBeDefined();
  if (fatalEntry === undefined) {
    return;
  }
  const startTime = Date.parse(fatalEntry.time) + 1000;
  const env = { ...process.env, MANAMURL_HOME: home };

  const second = await startController({
    env,
    clock: new TestClock(startTime),
    ids: new SequenceIdSource(),
  });
  expect(second.kind).toBe("success");
  if (second.kind !== "success") {
    return;
  }
  const problems = second.value.problems.present();
  expect(problems).toHaveLength(1);
  expect(problems[0]?.key).toBe("last-end");
  expect(problems[0]?.error.what).toContain(fatalEntry.time);
  expect(problems[0]?.error.next).toContain("manamurl logs");
  await second.value.stop();

  const third = await startController({
    env,
    clock: new TestClock(startTime + 1000),
    ids: new SequenceIdSource(),
  });
  expect(third.kind).toBe("success");
  if (third.kind !== "success") {
    return;
  }
  expect(third.value.problems.present()).toHaveLength(0);
  await third.value.stop();
});
