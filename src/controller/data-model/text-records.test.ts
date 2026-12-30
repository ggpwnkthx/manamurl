import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  type ConfirmationRequestRecord,
  confirmationRequestKind,
  type SavedCommandRecord,
  type ScheduleRecord,
  type ScheduleRunRecord,
  savedCommandKind,
  scheduleKind,
  scheduleRunKind,
  settingKind,
  type TemplateRecord,
  templateKind,
} from "../../shared/records/texts";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";

async function requireStore(directory: string, clock: TestClock): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock,
  });
  if (opened.kind !== "success") {
    throw new Bug(`the store did not open: ${opened.kind}`);
  }
  return opened.value;
}

test("DAT-9: the records of table 6 keep their contents", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-text-records-"));
  const clock = new TestClock(1_000);
  try {
    const template: TemplateRecord = {
      id: "a100000001",
      name: "Template one",
      projects: ["aa00000001", "aa00000002"],
      text: "Work on {{task}}",
    };
    const savedCommand: SavedCommandRecord = {
      id: "a100000002",
      name: "Saved command one",
      projects: "all",
      text: "bun test",
      atStart: true,
    };
    const cronSchedule: ScheduleRecord = {
      id: "a100000003",
      projectId: "aa00000001",
      cron: "0 9 * * *",
      action: "start",
      text: "Start the daily run",
      workspaceId: "bb00000001",
      on: true,
      offCause: "the workspace was removed",
    };
    const atSchedule: ScheduleRecord = {
      id: "a100000004",
      projectId: "aa00000001",
      at: 2_000,
      action: "message",
      text: "Send the message",
      on: false,
    };
    const scheduleRun: ScheduleRunRecord = {
      projectId: "aa00000001",
      scheduleId: "a100000003",
      at: 3_000,
      result: "success",
      cause: "the schedule was off",
      missed: 2,
    };
    const setting = {
      name: "some.setting",
      value: { enabled: true, count: 3, label: "example" },
    };
    const confirmation: ConfirmationRequestRecord = {
      id: "a100000005",
      method: "workspace.remove",
      parameters: { workspaceId: "bb00000001", force: true },
      effect: "ef00000001",
      endsAt: 4_000,
      decision: "approved",
      by: {
        kind: "person",
        workspaceId: "bb00000001",
        name: "A person",
        via: "window",
      },
      reason: "the work is saved",
    };

    const store = await requireStore(directory, clock);
    expect((await store.put(templateKind, template)).kind).toBe("success");
    expect((await store.put(savedCommandKind, savedCommand)).kind).toBe("success");
    expect((await store.put(scheduleKind, cronSchedule)).kind).toBe("success");
    expect((await store.put(scheduleKind, atSchedule)).kind).toBe("success");
    expect((await store.put(scheduleRunKind, scheduleRun)).kind).toBe("success");
    expect((await store.put(settingKind, setting)).kind).toBe("success");
    expect((await store.put(confirmationRequestKind, confirmation)).kind).toBe("success");
    await store.close();

    const reopened = await requireStore(directory, new TestClock(2_000));
    expect(reopened.get(templateKind, [template.id])).toEqual({ found: true, item: template });
    expect(reopened.get(savedCommandKind, [savedCommand.id])).toEqual({
      found: true,
      item: savedCommand,
    });
    expect(reopened.get(scheduleKind, [cronSchedule.projectId, cronSchedule.id])).toEqual({
      found: true,
      item: cronSchedule,
    });
    expect(reopened.get(scheduleKind, [atSchedule.projectId, atSchedule.id])).toEqual({
      found: true,
      item: atSchedule,
    });
    expect(
      reopened.get(scheduleRunKind, [
        scheduleRun.projectId,
        scheduleRun.scheduleId,
        String(scheduleRun.at),
      ]),
    ).toEqual({ found: true, item: scheduleRun });
    expect(reopened.get(settingKind, [setting.name])).toEqual({ found: true, item: setting });
    expect(reopened.get(confirmationRequestKind, [confirmation.id])).toEqual({
      found: true,
      item: confirmation,
    });
    await reopened.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("DAT-9: the list has a kind for each record of tables 2 to 6", () => {
  expect(ALL_RECORD_KINDS.map((kind) => kind.name)).toEqual([
    "controllerIdentity",
    "machineMove",
    "host",
    "harnessVersion",
    "harnessOnHost",
    "hostCleanup",
    "project",
    "workspace",
    "agentRun",
    "auditResult",
    "failedStart",
    "removal",
    "goal",
    "task",
    "attempt",
    "taskEvent",
    "queueEntry",
    "queueStatus",
    "agentMessage",
    "question",
    "report",
    "publicationRequest",
    "forward",
    "preview",
    "publishedBranch",
    "pullRequest",
    "device",
    "devicePermission",
    "operation",
    "keptText",
    "ownWords",
    "activityEvent",
    "seenMark",
    "reviewNote",
    "testRun",
    "login",
    "providerDefinition",
    "secret",
    "credentialCopy",
    "usage",
    "usageInterface",
    "librarySkill",
    "skillRepository",
    "keptSkill",
    "skillDecision",
    "givenSkill",
    "assessment",
    "template",
    "savedCommand",
    "schedule",
    "scheduleRun",
    "setting",
    "confirmationRequest",
    "gateReplacement",
  ]);
});

test("DAT-9: a schedule with two times is refused", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-text-records-"));
  const clock = new TestClock(1_000);
  try {
    const store = await requireStore(directory, clock);
    const both: ScheduleRecord = {
      id: "a100000006",
      projectId: "aa00000001",
      cron: "0 9 * * *",
      at: 5_000,
      action: "start",
      text: "Start the run",
      on: true,
    };
    const neither: ScheduleRecord = {
      id: "a100000007",
      projectId: "aa00000001",
      action: "start",
      text: "Start the run",
      on: true,
    };
    const bothResult = await store.put(scheduleKind, both);
    expect(bothResult.kind).toBe("failure");
    if (bothResult.kind === "failure") {
      expect(bothResult.reason).toBe("invalid");
      expect(bothResult.message).toContain("a schedule has a cron expression or one time");
    }
    const neitherResult = await store.put(scheduleKind, neither);
    expect(neitherResult.kind).toBe("failure");
    if (neitherResult.kind === "failure") {
      expect(neitherResult.reason).toBe("invalid");
      expect(neitherResult.message).toContain("a schedule has a cron expression or one time");
    }
    await store.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
