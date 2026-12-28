import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import { unknown } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { devicePermissionKind } from "../../shared/records/connections";
import { loginKind, secretKind } from "../../shared/records/credentials";
import { harnessOnHostKind, hostCleanupKind, hostKind } from "../../shared/records/hosts";
import { type QueueEntryRecord, queueEntryKind } from "../../shared/records/messages";
import {
  type ProjectRecord,
  projectKind,
  type WorkspaceRecord,
  workspaceKind,
} from "../../shared/records/projects";
import type { RecordKind } from "../../shared/records/record-kind";
import {
  type AgentRunRecord,
  agentRunKind,
  type RemovalRecord,
  removalKind,
} from "../../shared/records/runs";
import { skillDecisionKind } from "../../shared/records/skills";
import {
  type AttemptRecord,
  attemptKind,
  goalKind,
  type TaskEventRecord,
  type TaskRecord,
  taskEventKind,
  taskKind,
} from "../../shared/records/tasks";
import {
  type ScheduleRecord,
  type ScheduleRunRecord,
  scheduleKind,
  scheduleRunKind,
} from "../../shared/records/texts";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import {
  deleteRemovalRecord,
  removeHostRecords,
  removeLostHostRecords,
  removeOneRecord,
  removeProjectRecords,
} from "./remove-others";

const WORKSPACE_A = "aaaaaaaaaa";
const WORKSPACE_B = "bbbbbbbbbb";
const PROJECT_ID = "cccccccccc";
const TASK_ID = "dddddddddd";
const HOST_ID = "eeeeeeeeee";
const DEVICE_ID = "ffffffffff";
const GOAL_ID = "2222222222";
const SCHEDULE_ID = "1234567890";
const LOGIN_ID = "abcdef0123";
const PROVIDER_ID = "provider-one";
const LONG_ID = "11111111111111111111111111111111";

const project: ProjectRecord = {
  id: PROJECT_ID,
  name: "project-one",
  source: "https://example.test/project-one.git",
  settings: {},
  approvedAddresses: [],
};

const host = {
  id: HOST_ID,
  name: "host-one",
  logins: false,
  maxWorkspaces: 3,
};

function workspaceOf(id: string, name: string): WorkspaceRecord {
  return {
    id,
    name,
    projectId: PROJECT_ID,
    hostId: HOST_ID,
    state: "stopped",
    role: "independent",
    agentStartMark: "none",
    branch: "main",
    baseCommit: "abc123",
    startSettings: {},
    archived: false,
    pinned: false,
  };
}

function removalOf(id: string, overrides?: Partial<RemovalRecord>): RemovalRecord {
  return {
    id,
    name: `workspace-${id}`,
    projectId: PROJECT_ID,
    hostId: HOST_ID,
    state: "stopped",
    by: { kind: "person" },
    at: 2_000,
    omitted: [],
    lossConfirmed: false,
    hostLost: false,
    ...overrides,
  };
}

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

async function putRecord<T>(store: Store, kind: RecordKind<T>, value: T): Promise<void> {
  const result = await store.put(kind, value);
  switch (result.kind) {
    case "success":
      return;
    case "failure":
      throw new Bug(`put failed: ${result.reason} ${result.message}`);
    case "unknown":
      throw new Bug(`put unknown: ${result.message}`);
    default:
      return assertNever(result);
  }
}

async function withStore(run: (store: Store) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-remove-others-"));
  const store = await requireStore(directory, new TestClock(1_000));
  try {
    await run(store);
  } finally {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("DAT-30: a project removal deletes and keeps its records", async () => {
  await withStore(async (store) => {
    const goal = { projectId: PROJECT_ID, id: GOAL_ID, text: "the goal", progress: "started" };
    const task: TaskRecord = {
      projectId: PROJECT_ID,
      id: TASK_ID,
      name: "the-task",
      prompt: "Do the task",
      status: "running",
      position: 0,
      dependencies: [],
      reasons: [],
    };
    const attempt: AttemptRecord = {
      projectId: PROJECT_ID,
      taskId: TASK_ID,
      number: 1,
      hostId: HOST_ID,
      harness: "harness-one",
      skills: [],
    };
    const taskEvent: TaskEventRecord = {
      projectId: PROJECT_ID,
      taskId: TASK_ID,
      number: 1,
      at: 1_001,
      by: { kind: "person" },
      type: "planned",
      testException: false,
    };
    const schedule: ScheduleRecord = {
      id: SCHEDULE_ID,
      projectId: PROJECT_ID,
      cron: "0 * * * *",
      action: "message",
      text: "a scheduled message",
      on: true,
    };
    const scheduleRun: ScheduleRunRecord = {
      projectId: PROJECT_ID,
      scheduleId: SCHEDULE_ID,
      at: 1_002,
      result: "sent",
      missed: 0,
    };
    const secret = {
      range: PROJECT_ID,
      name: "secret-one",
      changedAt: 1_003,
      valueRef: { file: "keys" as const, key: "secret-one" },
    };
    const skillDecision = {
      projectId: PROJECT_ID,
      revision: "revision-one",
      approved: true,
      by: { kind: "person" },
      at: 1_004,
    };
    const permission = {
      device: DEVICE_ID,
      scope: "project" as const,
      scopeId: PROJECT_ID,
      decision: "allow" as const,
      suspended: false,
    };
    const removal = removalOf(WORKSPACE_A);

    await putRecord(store, projectKind, project);
    await putRecord(store, goalKind, goal);
    await putRecord(store, taskKind, task);
    await putRecord(store, attemptKind, attempt);
    await putRecord(store, taskEventKind, taskEvent);
    await putRecord(store, scheduleKind, schedule);
    await putRecord(store, scheduleRunKind, scheduleRun);
    await putRecord(store, secretKind, secret);
    await putRecord(store, skillDecisionKind, skillDecision);
    await putRecord(store, devicePermissionKind, permission);
    await putRecord(store, removalKind, removal);

    const removed = await removeProjectRecords(store, PROJECT_ID);
    expect(removed.kind).toBe("success");

    expect(store.get(projectKind, [PROJECT_ID])).toEqual({ found: false });
    expect(store.list(goalKind)).toEqual([]);
    expect(store.list(taskKind)).toEqual([]);
    expect(store.list(attemptKind)).toEqual([]);
    expect(store.list(taskEventKind)).toEqual([]);
    expect(store.list(scheduleKind)).toEqual([]);
    expect(store.list(scheduleRunKind)).toEqual([]);
    expect(store.list(secretKind)).toEqual([]);
    expect(store.list(skillDecisionKind)).toEqual([]);
    expect(store.list(devicePermissionKind)).toEqual([]);
    expect(store.list(removalKind).map((record) => record.value)).toEqual([removal]);

    await putRecord(store, projectKind, project);
    await putRecord(store, workspaceKind, workspaceOf(WORKSPACE_A, "workspace-a"));
    await putRecord(store, goalKind, goal);

    const refused = await removeProjectRecords(store, PROJECT_ID);
    expect(refused.kind).toBe("failure");
    if (refused.kind !== "failure") {
      throw new Bug("the removal was not refused");
    }
    expect(refused.reason).toBe("in_use");
    expect(store.get(projectKind, [PROJECT_ID])).toEqual({ found: true, item: project });
    expect(store.get(workspaceKind, [WORKSPACE_A])).toEqual({
      found: true,
      item: workspaceOf(WORKSPACE_A, "workspace-a"),
    });
    expect(store.get(goalKind, goalKind.key(goal))).toEqual({ found: true, item: goal });
    expect(store.list(removalKind).map((record) => record.value)).toEqual([removal]);
  });
});

test("DAT-30: a host removal deletes its records", async () => {
  await withStore(async (store) => {
    const harnessOnHost = {
      hostId: HOST_ID,
      harness: "harness-one",
      versions: ["1.0.0"],
      lastGoodVersion: "1.0.0",
    };
    const hostCleanup = {
      hostId: HOST_ID,
      object: "container" as const,
      name: "cleanup-container",
    };
    const removal = removalOf(WORKSPACE_A);

    await putRecord(store, hostKind, host);
    await putRecord(store, harnessOnHostKind, harnessOnHost);
    await putRecord(store, hostCleanupKind, hostCleanup);
    await putRecord(store, removalKind, removal);

    const removed = await removeHostRecords(store, HOST_ID);
    expect(removed.kind).toBe("success");

    expect(store.get(hostKind, [HOST_ID])).toEqual({ found: false });
    expect(store.list(harnessOnHostKind)).toEqual([]);
    expect(store.list(hostCleanupKind)).toEqual([]);
    expect(store.list(removalKind).map((record) => record.value)).toEqual([removal]);
  });
});

test("DAT-30: a lost host leaves a removal record for each workspace", async () => {
  await withStore(async (store) => {
    const workspaceA = workspaceOf(WORKSPACE_A, "workspace-a");
    const workspaceB = workspaceOf(WORKSPACE_B, "workspace-b");
    const queueEntry: QueueEntryRecord = {
      workspaceId: WORKSPACE_A,
      id: LONG_ID,
      text: "a queued message",
      source: { kind: "person" },
      position: 0,
      at: 1_001,
      sendNow: false,
      deliveryStatus: "waiting",
    };

    await putRecord(store, hostKind, host);
    await putRecord(store, workspaceKind, workspaceA);
    await putRecord(store, workspaceKind, workspaceB);
    await putRecord(store, queueEntryKind, queueEntry);

    const removed = await removeLostHostRecords(store, HOST_ID, (workspace) =>
      removalOf(workspace.id, {
        name: workspace.name,
        state: workspace.state,
        hostLost: true,
        lossConfirmed: true,
      }),
    );
    expect(removed.kind).toBe("success");

    expect(store.get(hostKind, [HOST_ID])).toEqual({ found: false });
    expect(store.list(workspaceKind)).toEqual([]);
    expect(store.list(queueEntryKind)).toEqual([]);
    const removals = store.list(removalKind).map((record) => record.value);
    expect(removals.length).toBe(2);
    expect(removals.every((record) => record.hostLost)).toBe(true);
    expect(removals.map((record) => record.id).sort()).toEqual([WORKSPACE_A, WORKSPACE_B]);
  });
});

test("DAT-30: a schedule goes with its runs, and a login alone", async () => {
  await withStore(async (store) => {
    const schedule: ScheduleRecord = {
      id: SCHEDULE_ID,
      projectId: PROJECT_ID,
      at: 5_000,
      action: "message",
      text: "a scheduled message",
      on: true,
    };
    const runOne: ScheduleRunRecord = {
      projectId: PROJECT_ID,
      scheduleId: SCHEDULE_ID,
      at: 5_001,
      result: "sent",
      missed: 0,
    };
    const runTwo: ScheduleRunRecord = {
      projectId: PROJECT_ID,
      scheduleId: SCHEDULE_ID,
      at: 5_002,
      result: "sent",
      missed: 1,
    };
    const login = {
      id: LOGIN_ID,
      provider: PROVIDER_ID,
      name: "Login One",
      projects: [PROJECT_ID],
      harnesses: ["harness-one"],
      revision: 1,
      valueRef: { file: "logins" as const, key: "login-one" },
    };
    const agentRun: AgentRunRecord = {
      workspaceId: WORKSPACE_B,
      runId: "7777777777",
      harness: "harness-one",
      harnessVersion: "1.0.0",
      startedAt: 1_001,
    };

    await putRecord(store, scheduleKind, schedule);
    await putRecord(store, scheduleRunKind, runOne);
    await putRecord(store, scheduleRunKind, runTwo);
    await putRecord(store, loginKind, login);
    await putRecord(store, agentRunKind, agentRun);

    const removedSchedule = await removeOneRecord(store, {
      kind: scheduleKind.name,
      parts: [PROJECT_ID, SCHEDULE_ID],
    });
    expect(removedSchedule.kind).toBe("success");
    expect(store.get(scheduleKind, [PROJECT_ID, SCHEDULE_ID])).toEqual({ found: false });
    expect(store.list(scheduleRunKind)).toEqual([]);

    const removedLogin = await removeOneRecord(store, {
      kind: loginKind.name,
      parts: [LOGIN_ID, PROVIDER_ID],
    });
    expect(removedLogin.kind).toBe("success");
    expect(store.get(loginKind, [LOGIN_ID, PROVIDER_ID])).toEqual({ found: false });
    expect(store.list(agentRunKind).map((record) => record.value)).toEqual([agentRun]);
  });
});

test("DAT-38 DAT-37: saved work goes only after a loss confirmation", async () => {
  await withStore(async (store) => {
    const savedValues: string[] = [];
    const deleteSavedWork = async (saved: string) => {
      savedValues.push(saved);
      return { kind: "success" as const, value: true as const };
    };

    await putRecord(
      store,
      removalKind,
      removalOf(WORKSPACE_A, { saved: "refs/manamurl/aaaaaaaaaa/" }),
    );
    const withoutWork = await deleteRemovalRecord(
      store,
      WORKSPACE_A,
      { work: false, lossConfirmed: false },
      deleteSavedWork,
    );
    expect(withoutWork.kind).toBe("success");
    expect(savedValues.length).toBe(0);
    expect(store.get(removalKind, [WORKSPACE_A])).toEqual({ found: false });

    const savedB = "refs/manamurl/bbbbbbbbbb/";
    await putRecord(store, removalKind, removalOf(WORKSPACE_B, { saved: savedB }));
    const unconfirmed = await deleteRemovalRecord(
      store,
      WORKSPACE_B,
      { work: true, lossConfirmed: false },
      deleteSavedWork,
    );
    expect(unconfirmed.kind).toBe("failure");
    if (unconfirmed.kind !== "failure") {
      throw new Bug("the deletion was not refused");
    }
    expect(unconfirmed.reason).toBe("loss_not_confirmed");
    expect(savedValues.length).toBe(0);
    expect(store.get(removalKind, [WORKSPACE_B]).found).toBe(true);

    const savedC = "refs/manamurl/cccccccccc/";
    const WORKSPACE_C = "1212121212";
    await putRecord(store, removalKind, removalOf(WORKSPACE_C, { saved: savedC }));
    const confirmed = await deleteRemovalRecord(
      store,
      WORKSPACE_C,
      { work: true, lossConfirmed: true },
      deleteSavedWork,
    );
    expect(confirmed.kind).toBe("success");
    expect(savedValues).toEqual([savedC]);
    expect(store.get(removalKind, [WORKSPACE_C])).toEqual({ found: false });
  });
});

test("DAT-38: a failed deletion of the work keeps the record", async () => {
  await withStore(async (store) => {
    const removal = removalOf(WORKSPACE_A, { saved: "refs/manamurl/aaaaaaaaaa/" });
    await putRecord(store, removalKind, removal);

    const result = await deleteRemovalRecord(
      store,
      WORKSPACE_A,
      { work: true, lossConfirmed: true },
      async () => unknown("timeout", "m"),
    );
    expect(result).toEqual(unknown("timeout", "m"));
    expect(store.list(removalKind).map((record) => record.value)).toEqual([removal]);
  });
});
