import { Database } from "bun:sqlite";
import { afterEach, expect, test } from "bun:test";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LogEntry, LogInput } from "../../shared/log/log-entry";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { startController } from "../components/start-controller";
import { logEvents } from "./events";
import { createLogger } from "./logger";
import { readLogEntries } from "./read-log";
import { createSecretRegistry } from "./redact";

const directories: string[] = [];

function makeDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-events-"));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

function makeLogger(directory: string, clock: TestClock, file = "controller.log") {
  return createLogger({
    file: join(directory, file),
    component: "controller",
    clock,
    registry: createSecretRegistry(),
    onLogFailure: () => undefined,
  });
}

function parseLines(text: string): LogEntry[] {
  return text
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as LogEntry);
}

test("DGN-3: each event of table 2 has its name and level", () => {
  const directory = makeDirectory();
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const logger = makeLogger(directory, clock);
  const calls: {
    input: LogInput;
    event: string;
    level: LogInput["level"];
    values: (string | number)[];
  }[] = [
    {
      input: logEvents.controllerStart("version-start-01"),
      event: "controller.start",
      level: "info",
      values: ["version-start-01"],
    },
    {
      input: logEvents.controllerEnd("version-end-01"),
      event: "controller.end",
      level: "info",
      values: ["version-end-01"],
    },
    {
      input: logEvents.storeMigration(41, 42),
      event: "store.migration",
      level: "info",
      values: [41, 42],
    },
    {
      input: logEvents.workspaceState(
        "workspace-state-01",
        "state-from-01",
        "state-to-01",
        "user request",
      ),
      event: "workspace.state",
      level: "info",
      values: ["workspace-state-01", "state-from-01", "state-to-01", "user request"],
    },
    {
      input: logEvents.hostState("host-state-01", "host-from-01", "host-to-01"),
      event: "host.state",
      level: "info",
      values: ["host-state-01", "host-from-01", "host-to-01"],
    },
    {
      input: logEvents.linkOpen("workspace-link-open-01", "reason-open-01"),
      event: "link.open",
      level: "info",
      values: ["workspace-link-open-01", "reason-open-01"],
    },
    {
      input: logEvents.linkClose("workspace-link-close-01", "reason-close-01"),
      event: "link.close",
      level: "info",
      values: ["workspace-link-close-01", "reason-close-01"],
    },
    {
      input: logEvents.publication(
        "workspace-publication-01",
        "branch-publication-01",
        "commit-publication-01",
      ),
      event: "publication",
      level: "info",
      values: ["workspace-publication-01", "branch-publication-01", "commit-publication-01"],
    },
    {
      input: logEvents.secretTransfer("workspace-secret-01", "secret-name-01"),
      event: "secret.transfer",
      level: "info",
      values: ["workspace-secret-01", "secret-name-01"],
    },
    {
      input: logEvents.permissionGranted("permission-01", "person-01"),
      event: "permission.granted",
      level: "info",
      values: ["permission-01", "person-01"],
    },
    {
      input: logEvents.engineFailure(
        "host-engine-01",
        "command-engine-01",
        "not known",
        "code-engine-01",
        "cause-engine-01",
      ),
      event: "engine.failure",
      level: "warn",
      values: [
        "host-engine-01",
        "command-engine-01",
        "not known",
        "code-engine-01",
        "cause-engine-01",
      ],
    },
    {
      input: logEvents.serverRefused("request-server-01", "code-server-01", "cause-server-01"),
      event: "server.refused",
      level: "warn",
      values: ["request-server-01", "code-server-01", "cause-server-01"],
    },
    {
      input: logEvents.agentRefused("workspace-agent-01", "code-agent-01", "cause-agent-01"),
      event: "agent.refused",
      level: "warn",
      values: ["workspace-agent-01", "code-agent-01", "cause-agent-01"],
    },
    {
      input: logEvents.auditFailed(
        "workspace-audit-01",
        ["check-audit-01", "check-audit-02"],
        "cause-audit-01",
      ),
      event: "audit.failed",
      level: "error",
      values: ["workspace-audit-01", "check-audit-01", "check-audit-02", "cause-audit-01"],
    },
    {
      input: logEvents.storeWriteFailed("cause-store-write-01"),
      event: "store.write_failed",
      level: "error",
      values: ["cause-store-write-01"],
    },
    {
      input: logEvents.badRecord("kind-bad-01", "id-bad-01", "cause-bad-01"),
      event: "store.bad_record",
      level: "error",
      values: ["kind-bad-01", "id-bad-01", "cause-bad-01"],
    },
    {
      input: logEvents.errorOutsideRequest(
        "task-outside-01",
        "request-outside-01",
        "cause-outside-01",
      ),
      event: "error.outside_request",
      level: "error",
      values: ["task-outside-01", "request-outside-01", "cause-outside-01"],
    },
    {
      input: logEvents.controllerFatal("cause-fatal-01"),
      event: "controller.fatal",
      level: "error",
      values: ["cause-fatal-01"],
    },
    {
      input: logEvents.controllerFatalTold("time-fatal-01"),
      event: "controller.fatal_told",
      level: "info",
      values: ["time-fatal-01"],
    },
  ];

  for (const call of calls) {
    logger.log(call.input);
  }

  const text = readFileSync(join(directory, "controller.log"), "utf8");
  const lines = text.split("\n").filter((line) => line !== "");
  expect(lines).toHaveLength(19);
  for (let index = 0; index < calls.length; index++) {
    const call = calls[index];
    const line = lines[index];
    if (call === undefined || line === undefined) {
      continue;
    }
    const entry = JSON.parse(line) as LogEntry;
    expect(entry.event).toBe(call.event);
    expect(entry.level).toBe(call.level);
    for (const value of call.values) {
      expect(line).toContain(String(value));
    }
    if (call.event === "workspace.state") {
      expect(entry.cause).toBe("user request");
    }
  }
});

test("DGN-3: a start with a bad record logs it", async () => {
  const home = makeDirectory();
  const env = { ...process.env, MANAMURL_HOME: home };
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const first = await startController({ env, clock, ids: new SequenceIdSource() });
  expect(first.kind).toBe("success");
  if (first.kind !== "success") {
    return;
  }
  const stateDirectory = first.value.directories.state;
  await first.value.stop();

  const database = new Database(join(stateDirectory, "store.db"));
  try {
    database
      .query("INSERT INTO records(kind, key, value, revision) VALUES (?, ?, ?, ?)")
      .run("nope", JSON.stringify(["bad-id"]), JSON.stringify({ id: "bad-id" }), 99);
  } finally {
    database.close();
  }

  const second = await startController({ env, clock, ids: new SequenceIdSource() });
  expect(second.kind).toBe("success");
  if (second.kind !== "success") {
    return;
  }
  await second.value.stop();

  const entries = parseLines(readFileSync(join(stateDirectory, "controller.log"), "utf8"));
  const badEntries = entries.filter((entry) => entry.event === "store.bad_record");
  expect(badEntries).toHaveLength(1);
  expect(badEntries[0]?.level).toBe("error");
  expect(badEntries[0]?.message).toContain("nope");
});

test("DGN-13: entries are selected by workspace, host and request", () => {
  const directory = makeDirectory();
  const clock = new TestClock(Date.UTC(2026, 0, 1));
  const fileA = makeLogger(directory, clock, "controller.log");
  const fileB = makeLogger(directory, clock, "controller-1.log");

  const log = (
    logger: ReturnType<typeof makeLogger>,
    message: string,
    workspace: string,
    host: string,
    request: string,
  ) => {
    logger.log({
      level: "info",
      event: "test.event",
      message,
      workspace,
      host,
      request,
    });
  };

  log(fileA, "E0", "workspace-one", "host-one", "request-one");
  clock.advance(1000);
  log(fileB, "E1", "workspace-two", "host-two", "request-two");
  clock.advance(1000);
  log(fileB, "E2", "workspace-one", "host-two", "request-one");
  clock.advance(1000);
  log(fileA, "E3", "workspace-two", "host-one", "request-two");
  appendFileSync(join(directory, "controller-1.log"), "not a json object\n");

  const select = (selection: { workspace?: string; host?: string; request?: string }) => {
    const result = readLogEntries(directory, selection);
    expect(result.unreadable).toBe(1);
    return result.entries.map((entry) => entry.message);
  };

  expect(select({ workspace: "workspace-one" })).toEqual(["E0", "E2"]);
  expect(select({ workspace: "workspace-two" })).toEqual(["E1", "E3"]);
  expect(select({ host: "host-one" })).toEqual(["E0", "E3"]);
  expect(select({ host: "host-two" })).toEqual(["E1", "E2"]);
  expect(select({ request: "request-one" })).toEqual(["E0", "E2"]);
  expect(select({ request: "request-two" })).toEqual(["E1", "E3"]);
});

test("DGN-14: the level changes in a running logger", () => {
  const directory = makeDirectory();
  const logger = makeLogger(directory, new TestClock(Date.UTC(2026, 0, 1)));

  logger.log({ level: "debug", event: "test.before", message: "before-debug" });
  logger.setLevel("debug");
  logger.log({ level: "debug", event: "test.after", message: "after-debug" });

  const entries = parseLines(readFileSync(join(directory, "controller.log"), "utf8"));
  expect(entries.map((entry) => entry.message)).toEqual(["after-debug"]);
});
