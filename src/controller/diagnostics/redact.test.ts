import { afterEach, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LogSubject } from "../../shared/log/log-entry";
import { parseSecret, type Secret } from "../../shared/secret";
import { TestClock } from "../../testing/test-clock";
import { createLogger } from "./logger";
import { createSecretRegistry, type SecretRegistry } from "./redact";

const directories: string[] = [];

function makeStateDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-redact-"));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

function makeSecret(text: string): Secret {
  const parsed = parseSecret(text);
  if (parsed.kind !== "success") {
    throw new Error("expected a secret");
  }
  return parsed.value;
}

function makeLogger(
  directory: string,
  registry: SecretRegistry,
  onLogFailure: (message: string) => void = () => undefined,
) {
  return createLogger({
    file: join(directory, "controller.log"),
    component: "controller",
    clock: new TestClock(Date.UTC(2026, 0, 1)),
    registry,
    onLogFailure,
  });
}

test("DGN-5: a known secret value is never in the log", () => {
  const directory = makeStateDirectory();
  const registry = createSecretRegistry();
  const prefix = randomBytes(8).toString("hex");
  const values = [
    `${prefix}${randomBytes(4).toString("hex")}`,
    prefix,
    randomBytes(16).toString("hex"),
    randomBytes(16).toString("hex"),
    randomBytes(16).toString("hex"),
  ];
  for (const value of values) {
    registry.add(makeSecret(value));
  }
  const logger = makeLogger(directory, registry);
  for (const value of values) {
    logger.log({ level: "error", event: "test.secret", message: value, cause: value });
  }

  const text = readFileSync(join(directory, "controller.log"), "utf8");
  for (const value of values) {
    expect(text).not.toContain(value);
  }
  expect(text.split("[secret]").length - 1).toBe(10);
});

test("DGN-6: an external text shows [secret]", () => {
  const directory = makeStateDirectory();
  const registry = createSecretRegistry();
  registry.add(makeSecret("s3cret-word"));
  const logger = makeLogger(directory, registry);
  logger.log({
    level: "error",
    event: "test.external",
    message: "The operation failed.",
    cause: "fatal: https://x:s3cret-word@host/a.git",
  });

  const text = readFileSync(join(directory, "controller.log"), "utf8");
  expect(text).toContain("fatal: https://x:[secret]@host/a.git");
});

test("DGN-7: work of the person gives only size and identifier", () => {
  const directory = makeStateDirectory();
  const logger = makeLogger(directory, createSecretRegistry());
  logger.log({
    level: "info",
    event: "test.about",
    message: "The prompt was handled.",
    about: { kind: "prompt", bytes: 12, id: "a" },
  });
  const aboutWithText = {
    kind: "prompt",
    bytes: 12,
    id: "b",
    text: "my prompt",
  } as LogSubject;
  logger.log({
    level: "info",
    event: "test.about",
    message: "The prompt was handled.",
    about: aboutWithText,
  });

  const text = readFileSync(join(directory, "controller.log"), "utf8");
  const lines = text.split("\n").filter((line) => line !== "");
  expect(lines).toHaveLength(2);
  const first = JSON.parse(lines[0] ?? "") as { about?: Record<string, unknown> };
  expect(first.about).toEqual({ kind: "prompt", bytes: 12, id: "a" });
  const second = JSON.parse(lines[1] ?? "") as { about?: Record<string, unknown> };
  expect(second.about).toEqual({ kind: "prompt", bytes: 12, id: "b" });
  expect(text).not.toContain("my prompt");
});

test("DGN-10: a failed write tells once and does not throw", () => {
  const directory = makeStateDirectory();
  const logPath = join(directory, "controller.log");
  mkdirSync(logPath);
  const failures: string[] = [];
  const logger = makeLogger(directory, createSecretRegistry(), (message) => {
    failures.push(message);
  });

  expect(() => {
    logger.log({ level: "error", event: "test.one", message: "The first failed." });
    logger.log({ level: "error", event: "test.two", message: "The second failed." });
    logger.log({ level: "error", event: "test.three", message: "The third failed." });
  }).not.toThrow();
  expect(failures).toHaveLength(1);
});
