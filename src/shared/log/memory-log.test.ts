import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TestClock } from "../../testing/test-clock";
import type { LogInput } from "./log-entry";
import { createMemoryLog } from "./memory-log";

test("DGN-11: the answer has the newest entries and at most 1 MiB", () => {
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const log = createMemoryLog(clock);
  for (let index = 1; index <= 2048; index++) {
    const prefix = `${index}:`;
    log.log({
      level: "info",
      event: "test.event",
      message: prefix + "x".repeat(1024 - prefix.length),
    });
  }
  const text = log.newest();
  expect(Buffer.byteLength(text)).toBeLessThanOrEqual(1048576);
  const lines = text.split("\n").filter((line) => line !== "");
  expect(lines.length).toBeGreaterThan(0);
  const last = lines[lines.length - 1];
  expect(last).toBeDefined();
  if (last !== undefined) {
    const entry = JSON.parse(last) as { message: string };
    expect(entry.message.startsWith("2048:")).toBe(true);
  }
  for (const line of lines) {
    const entry = JSON.parse(line) as { message: string };
    expect(entry.message.startsWith("1:")).toBe(false);
  }
});

test("DGN-46: the memory log writes no file", () => {
  const source = readFileSync(join(import.meta.dir, "memory-log.ts"), "utf8");
  expect(source).not.toContain("node:fs");
  expect(source).not.toContain("Bun.write");
});

test("DGN-50: the supervisor log takes no work of the person", () => {
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const log = createMemoryLog(clock);
  const input = {
    level: "info",
    event: "test.event",
    message: "started",
    text: "my prompt",
  } as LogInput;
  log.log(input);
  const text = log.newest();
  expect(text).toContain("started");
  expect(text).not.toContain("my prompt");
});
