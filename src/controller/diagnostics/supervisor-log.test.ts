import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Outcome, success } from "../../shared/outcome";
import { OutsideText } from "../../shared/outside-text";
import { parseSecret } from "../../shared/secret";
import { TestClock } from "../../testing/test-clock";
import { createLogger } from "./logger";
import { createSecretRegistry, type SecretRegistry } from "./redact";
import { keepSupervisorLog, readSupervisorLog } from "./supervisor-log";

const directories: string[] = [];

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-supervisor-log-"));
  directories.push(directory);
  return directory;
}

function makeLogger(directory: string, clock: TestClock, registry: SecretRegistry) {
  return createLogger({
    file: join(directory, "controller.log"),
    component: "controller",
    clock,
    registry,
    onLogFailure: () => undefined,
  });
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

test("DGN-47: the log is kept in a file before a stop", async () => {
  const directory = makeDirectory();
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const registry = createSecretRegistry();
  const parsed = parseSecret("secret-value-for-test");
  expect(parsed.kind).toBe("success");
  if (parsed.kind !== "success") {
    return;
  }
  registry.add(parsed.value);
  const first = JSON.stringify({
    time: "t1",
    level: "info",
    component: "supervisor",
    event: "one",
    message: "hello",
  });
  const second = JSON.stringify({
    time: "t2",
    level: "info",
    component: "supervisor",
    event: "two",
    message: "secret-value-for-test",
  });
  const twoLines = `${first}\n${second}\n`;
  const result = await keepSupervisorLog(
    {
      stateDirectory: directory,
      clock,
      logger: makeLogger(directory, clock, registry),
      registry,
    },
    "workspace-1",
    async () => success(twoLines),
  );
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    return;
  }
  const text = readFileSync(result.value, "utf8");
  const lines = text.split("\n").filter((line) => line !== "");
  expect(lines).toHaveLength(2);
  expect(text).toContain("[secret]");
  expect(text).not.toContain("secret-value-for-test");
  expect(statSync(result.value).mode & 0o777).toBe(0o600);
});

test("DGN-48: a silent supervisor gives up after 5 seconds", async () => {
  const directory = makeDirectory();
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const registry = createSecretRegistry();
  const context = {
    stateDirectory: directory,
    clock,
    logger: makeLogger(directory, clock, registry),
    registry,
  };
  const never: Promise<Outcome<string>> = new Promise(() => undefined);
  let settled = false;
  const pending = keepSupervisorLog(context, "workspace-1", () => never).then((result) => {
    settled = true;
    return result;
  });
  await Promise.resolve();
  clock.advance(4999);
  await Promise.resolve();
  expect(settled).toBe(false);
  clock.advance(1);
  const result = await pending;
  expect(settled).toBe(true);
  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("timeout");
    expect(result.message).toBe("the supervisor gave no log in 5 seconds");
  }
  const logText = readFileSync(join(directory, "controller.log"), "utf8");
  const entries = logText
    .split("\n")
    .filter((line) => line !== "")
    .map(
      (line) =>
        JSON.parse(line) as {
          level: string;
          event: string;
          workspace?: string;
          code?: string;
          cause?: string;
        },
    );
  expect(entries).toHaveLength(1);
  const entry = entries[0];
  expect(entry).toBeDefined();
  if (entry !== undefined) {
    expect(entry.level).toBe("warn");
    expect(entry.event).toBe("supervisor.log_absent");
    expect(entry.workspace).toBe("workspace-1");
    expect(entry.code).toBe("workspace-no-answer");
    expect(entry.cause).toBe("the supervisor gave no log in 5 seconds");
  }
});

test("DGN-12: the kept log is text from outside", async () => {
  const directory = makeDirectory();
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const registry = createSecretRegistry();
  const context = {
    stateDirectory: directory,
    clock,
    logger: makeLogger(directory, clock, registry),
    registry,
  };
  const older = await keepSupervisorLog(context, "workspace-1", async () =>
    success("older line\n"),
  );
  expect(older.kind).toBe("success");
  clock.advance(5000);
  const newer = await keepSupervisorLog(context, "workspace-1", async () =>
    success("newer line\n"),
  );
  expect(newer.kind).toBe("success");
  const result = await readSupervisorLog(directory, "workspace-1");
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value.found).toBe(true);
    if (result.value.found) {
      expect(result.value.item).toBeInstanceOf(OutsideText);
      expect(result.value.item.source).toBe("agent");
      expect(result.value.item.raw).toBe("newer line\n");
    }
  }
  const absent = await readSupervisorLog(directory, "workspace-absent");
  expect(absent.kind).toBe("success");
  if (absent.kind === "success") {
    expect(absent.value.found).toBe(false);
  }
});
