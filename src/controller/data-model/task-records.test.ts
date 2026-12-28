import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import type { RecordKind } from "../../shared/records/record-kind";
import {
  type AttemptRecord,
  attemptKind,
  type GoalRecord,
  goalKind,
  type TaskEventRecord,
  type TaskRecord,
  taskEventKind,
  taskKind,
} from "../../shared/records/tasks";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import { renameWorkspace } from "./create";

async function openTestStore(stateDirectory: string): Promise<Store> {
  const result = await openStore({
    stateDirectory,
    kinds: ALL_RECORD_KINDS,
    clock: new TestClock(1000),
  });
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
      throw new Bug(`open failed: ${result.reason} ${result.message}`);
    case "unknown":
      throw new Bug(`open unknown: ${result.message}`);
    default:
      return assertNever(result);
  }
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

function getRecord<T>(store: Store, kind: RecordKind<T>, value: T): T {
  const result = store.get(kind, kind.key(value));
  if (!result.found) {
    throw new Bug(`record ${kind.name} is absent`);
  }
  return result.item;
}

function workspaceIdOf(attempt: AttemptRecord): string {
  if (attempt.workspaceId === undefined) {
    throw new Bug("the attempt has no workspace identifier");
  }
  return attempt.workspaceId;
}

test("DAT-9: the records of the plan keep their contents", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-task-records-"));
  try {
    const goal: GoalRecord = {
      projectId: "aaaaaaaaaa",
      id: "bbbbbbbbbb",
      text: "Finish the demo project",
      progress: "the first task is done",
    };
    const task: TaskRecord = {
      projectId: "aaaaaaaaaa",
      id: "cccccccccc",
      name: "task-alpha",
      prompt: "Do the first part of the work",
      status: "queued",
      position: 2,
      dependencies: ["cccccccccd"],
      reasons: ["ccccccccce"],
      currentAttempt: 1,
      historyCut: false,
    };
    const attempt: AttemptRecord = {
      projectId: "aaaaaaaaaa",
      taskId: task.id,
      number: 1,
      hostId: "0123456789",
      harness: "claude-code",
      model: "test-model",
      skills: ["skill-one", "skill-two"],
      result: "started",
      workspaceId: "dddddddddd",
    };
    const taskEvent: TaskEventRecord = {
      projectId: "aaaaaaaaaa",
      taskId: task.id,
      number: 2,
      at: 3000,
      by: { kind: "orchestrator", workspaceId: "dddddddddd", name: "orchestrator", via: "window" },
      type: "status_changed",
      evidence: "the status changed from queued to running",
      testException: false,
    };

    const first = await openTestStore(stateDirectory);
    await putRecord(first, goalKind, goal);
    await putRecord(first, taskKind, task);
    await putRecord(first, attemptKind, attempt);
    await putRecord(first, taskEventKind, taskEvent);
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      expect(getRecord(second, goalKind, goal)).toEqual(goal);
      expect(getRecord(second, taskKind, task)).toEqual(task);
      expect(getRecord(second, attemptKind, attempt)).toEqual(attempt);
      expect(getRecord(second, taskEventKind, taskEvent)).toEqual(taskEvent);
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-11: two attempts name their workspaces by identifier", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-task-attempts-"));
  try {
    const projectId = "aaaaaaaaaa";
    const taskId = "bbbbbbbbbb";
    const workspaceOne: WorkspaceRecord = {
      id: "1111111111",
      name: "first-workspace",
      projectId,
      hostId: "0123456789",
      state: "running",
      role: "task",
      agentStartMark: "started",
      branch: "main",
      baseCommit: "0123456789abcdef0123456789abcdef01234567",
      startSettings: {},
      archived: false,
      pinned: false,
    };
    const workspaceTwo: WorkspaceRecord = {
      ...workspaceOne,
      id: "2222222222",
      name: "second-workspace",
    };
    const attemptOne: AttemptRecord = {
      projectId,
      taskId,
      number: 1,
      hostId: "0123456789",
      harness: "claude-code",
      skills: [],
      workspaceId: workspaceOne.id,
    };
    const attemptTwo: AttemptRecord = {
      projectId,
      taskId,
      number: 2,
      hostId: "0123456789",
      harness: "claude-code",
      skills: [],
      workspaceId: workspaceTwo.id,
    };

    const store = await openTestStore(stateDirectory);
    try {
      await putRecord(store, workspaceKind, workspaceOne);
      await putRecord(store, workspaceKind, workspaceTwo);
      await putRecord(store, attemptKind, attemptOne);
      await putRecord(store, attemptKind, attemptTwo);

      const renamed = await renameWorkspace(store, workspaceOne.id, "renamed-workspace");
      expect(renamed.kind).toBe("success");

      const storedOne = getRecord(store, attemptKind, attemptOne);
      const storedTwo = getRecord(store, attemptKind, attemptTwo);
      expect(store.get(workspaceKind, [workspaceIdOf(storedOne)])).toEqual({
        found: true,
        item: { ...workspaceOne, name: "renamed-workspace" },
      });
      expect(store.get(workspaceKind, [workspaceIdOf(storedTwo)])).toEqual({
        found: true,
        item: workspaceTwo,
      });
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-12: a reason is not a dependency", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-task-reasons-"));
  try {
    const task: TaskRecord = {
      projectId: "aaaaaaaaaa",
      id: "cccccccccc",
      name: "task-with-reason",
      prompt: "Start without waiting for the earlier task",
      status: "queued",
      position: 1,
      dependencies: [],
      reasons: ["bbbbbbbbbb"],
      historyCut: false,
    };

    const first = await openTestStore(stateDirectory);
    await putRecord(first, taskKind, task);
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      const stored = getRecord(second, taskKind, task);
      expect(stored.dependencies).toEqual([]);
      expect(stored.reasons).toEqual(["bbbbbbbbbb"]);
      expect(stored).toEqual(task);
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
