import { expect, onTestFinished, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { openHostRecords } from "../hosts/host-records";
import { enginePrograms } from "../hosts/select-engine";
import { type Controller, startController } from "./start-controller";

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
  // A home of its own: the log of the shared home of the suite also has the lines of other files.
  const home = await mkdtemp(join(tmpdir(), "manamurl-start-controller-"));
  onTestFinished(() => rm(home, { recursive: true, force: true }));
  const started = await startController({
    env: { ...process.env, MANAMURL_HOME: home },
    clock,
    ids,
  });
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

function logEntries(directory: string): Record<string, unknown>[] {
  const path = join(directory, "controller.log");
  if (!existsSync(path)) {
    return [];
  }
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

function engineReportEntries(directory: string): Record<string, unknown>[] {
  return logEntries(directory).filter((entry) => entry.event === "machine.engines");
}

async function waitFor(condition: () => boolean): Promise<void> {
  const deadline = systemClock.now() + 10000;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error("Timed out waiting for condition");
    }
    await new Promise<void>((resolve) => systemClock.after(1, resolve));
  }
}

function absentPrograms(clock: TestClock) {
  return enginePrograms({ kind: "local", env: { PATH: "/manamurl-no-engine-program" } }, clock);
}

test("INS-12: a machine without an engine still has a controller", async () => {
  const home = await mkdtemp(join(tmpdir(), "manamurl-start-controller-"));
  const clock = new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678));
  let controller: Controller | undefined;
  try {
    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock,
      ids: new SequenceIdSource(),
      programs: absentPrograms(clock),
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    const running = started.value;
    controller = running;
    expect(openHostRecords(running.store, new SequenceIdSource()).get("local").found).toBe(true);
    await waitFor(
      () =>
        running.hosts.status("local").state === "offline" &&
        engineReportEntries(running.directories.state).some((entry) =>
          String(entry.message).includes("manamurl host add"),
        ),
    );
    expect(running.hosts.status("local").state).toBe("offline");
    const report = engineReportEntries(running.directories.state).find((entry) =>
      String(entry.message).includes("manamurl host add"),
    );
    expect(report).toBeDefined();
    expect(report?.level).toBe("info");
  } finally {
    if (controller !== undefined) {
      await controller.stop();
    }
    await rm(home, { recursive: true, force: true });
  }
});

test("INS-12: the engine report comes only at the first start", async () => {
  const home = await mkdtemp(join(tmpdir(), "manamurl-start-controller-"));
  let controller: Controller | undefined;
  try {
    const firstClock = new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678));
    const first = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock: firstClock,
      ids: new SequenceIdSource(),
      programs: absentPrograms(firstClock),
    });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") {
      return;
    }
    controller = first.value;
    const firstState = controller.directories.state;
    await waitFor(() => engineReportEntries(firstState).length > 0);
    await controller.stop();
    controller = undefined;
    const before = engineReportEntries(firstState).length;
    expect(before).toBeGreaterThan(0);

    const secondClock = new TestClock(Date.UTC(2025, 0, 2, 3, 5, 5, 678));
    const second = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock: secondClock,
      ids: new SequenceIdSource(),
      programs: absentPrograms(secondClock),
    });
    expect(second.kind).toBe("success");
    if (second.kind !== "success") {
      return;
    }
    controller = second.value;
    await waitFor(() => controller?.hosts.status("local").state === "offline");
    await controller.stop();
    controller = undefined;
    expect(engineReportEntries(firstState).length).toBe(before);
  } finally {
    if (controller !== undefined) {
      await controller.stop();
    }
    await rm(home, { recursive: true, force: true });
  }
});

test("INS-12: a controller without programs starts no engine command", async () => {
  const home = await mkdtemp(join(tmpdir(), "manamurl-start-controller-"));
  const clock = new TestClock(Date.UTC(2025, 0, 2, 3, 4, 5, 678));
  let controller: Controller | undefined;
  try {
    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock,
      ids: new SequenceIdSource(),
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    controller = started.value;
    expect(openHostRecords(controller.store, new SequenceIdSource()).get("local").found).toBe(true);
    expect(controller.hosts.status("local").state).toBe("connecting");
  } finally {
    if (controller !== undefined) {
      await controller.stop();
    }
    await rm(home, { recursive: true, force: true });
  }
});
