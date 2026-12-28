import { expect, test } from "bun:test";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { startController } from "./start-controller";

const TABLE_ONE_FIELDS = [
  "time",
  "level",
  "component",
  "event",
  "message",
  "request",
  "workspace",
  "host",
  "project",
  "result",
  "code",
  "cause",
];

test("DGN-1: each log line is one JSON object with the fields of table 1", async () => {
  const clock = new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678));
  const ids = new SequenceIdSource();
  const started = await startController({ env: { ...process.env }, clock, ids });
  expect(started.kind).toBe("success");
  if (started.kind !== "success") {
    return;
  }
  const controller = started.value;
  expect(controller.clock).toBe(clock);
  expect(controller.ids).toBe(ids);
  await controller.stop();

  const logPath = join(controller.directories.state, "controller.log");
  const text = await readFile(logPath, "utf8");
  const lines = text.split("\n").filter((line) => line !== "");
  expect(lines).toHaveLength(2);
  for (const line of lines) {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    expect(Object.keys(parsed).slice(0, 5)).toEqual([
      "time",
      "level",
      "component",
      "event",
      "message",
    ]);
    for (const key of Object.keys(parsed)) {
      expect(TABLE_ONE_FIELDS).toContain(key);
    }
    expect(typeof parsed.time).toBe("string");
    expect(String(parsed.time)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  }
});

test("DGN-2: the log is in the state directory with the mode 0600", async () => {
  const previousUmask = process.umask(0);
  try {
    const clock = new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678));
    const ids = new SequenceIdSource();
    const started = await startController({ env: { ...process.env }, clock, ids });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    const controller = started.value;
    await controller.stop();

    const logPath = join(controller.directories.state, "controller.log");
    const info = await stat(logPath);
    expect(info.mode & 0o777).toBe(0o600);
  } finally {
    process.umask(previousUmask);
  }
});
