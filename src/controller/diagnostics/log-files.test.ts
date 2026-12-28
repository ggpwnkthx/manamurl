import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatLogEntry } from "../../shared/log/log-entry";
import { TestClock } from "../../testing/test-clock";
import { pruneLogs } from "./log-files";
import { createLogger } from "./logger";
import { createSecretRegistry } from "./redact";

const directories: string[] = [];

function makeStateDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-logs-"));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

test("DGN-45: 12 MiB of entries give three files of at most 5 MiB", () => {
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const directory = makeStateDirectory();
  const logger = createLogger({
    file: join(directory, "controller.log"),
    component: "controller",
    clock,
    registry: createSecretRegistry(),
    onLogFailure: () => undefined,
  });
  const time = new Date(clock.now()).toISOString();
  const base = {
    time,
    level: "info" as const,
    component: "controller" as const,
    event: "test.event",
    message: "",
  };
  const baseLength = Buffer.byteLength(formatLogEntry(base));
  const message = "x".repeat(1024 - baseLength);
  const line = formatLogEntry({ ...base, message });
  expect(Buffer.byteLength(line)).toBe(1024);

  const entryCount = (12 * 1048576) / 1024;
  for (let index = 0; index < entryCount; index++) {
    logger.log({ level: "info", event: "test.event", message });
  }

  const files = readdirSync(directory).filter((name) => name.endsWith(".log"));
  expect(files.length).toBe(3);
  let total = 0;
  for (const name of files) {
    const size = statSync(join(directory, name)).size;
    expect(size).toBeLessThanOrEqual(5242880);
    total += size;
  }
  expect(total).toBe(12 * 1048576);
});

test("DGN-8: the oldest file goes when the sum is above 50 MiB", () => {
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const directory = makeStateDirectory();
  const fileSize = 5 * 1048576;

  for (let index = 1; index <= 11; index++) {
    const time = new Date(clock.now() - (11 - index) * 1000).toISOString();
    const line = formatLogEntry({
      time,
      level: "info",
      component: "controller",
      event: "test.event",
      message: "x",
    });
    const content = `${"x".repeat(fileSize - Buffer.byteLength(line) - 1)}\n${line}`;
    expect(Buffer.byteLength(content)).toBe(fileSize);
    writeFileSync(join(directory, `controller-${index}.log`), content);
  }

  pruneLogs(directory, clock);

  expect(existsSync(join(directory, "controller-1.log"))).toBe(false);
  const files = readdirSync(directory).filter((name) => name.endsWith(".log"));
  expect(files.length).toBe(10);
});

test("DGN-9: a file with only old entries goes after 15 days", () => {
  const start = Date.UTC(2026, 0, 1);
  const clock = new TestClock(start);
  const directory = makeStateDirectory();
  const time = new Date(start).toISOString();

  writeFileSync(
    join(directory, "supervisor-a-1.log"),
    formatLogEntry({
      time,
      level: "info",
      component: "supervisor",
      event: "test.event",
      message: "x",
    }),
  );
  writeFileSync(
    join(directory, "controller-1.log"),
    formatLogEntry({
      time,
      level: "info",
      component: "controller",
      event: "test.event",
      message: "x",
    }),
  );

  clock.advance(15 * 86400000);
  const logger = createLogger({
    file: join(directory, "controller.log"),
    component: "controller",
    clock,
    registry: createSecretRegistry(),
    onLogFailure: () => undefined,
  });
  logger.log({ level: "info", event: "test.event", message: "x" });

  const files = readdirSync(directory).filter((name) => name.endsWith(".log"));
  expect(files).toEqual(["controller.log"]);
});
