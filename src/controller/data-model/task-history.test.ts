import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import { success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  type TaskEventRecord,
  type TaskRecord,
  taskEventKind,
  taskKind,
} from "../../shared/records/tasks";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import { appendTaskEvent } from "./task-history";

const PROJECT_ID = "aaaaaaaaaa";
const TASK_ID = "bbbbbbbbbb";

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

async function putTask(store: Store, task: TaskRecord): Promise<void> {
  const result = await store.put(taskKind, task);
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

async function putInitialEvents(store: Store, count: number): Promise<void> {
  const result = await store.transact((tx) => {
    for (let number = 1; number <= count; number += 1) {
      tx.put(taskEventKind, {
        projectId: PROJECT_ID,
        taskId: TASK_ID,
        number,
        at: 1000 + number,
        by: { kind: "automatic" },
        type: "status_changed",
        testException: number === 2,
      } satisfies TaskEventRecord);
    }
    return success(true);
  });
  switch (result.kind) {
    case "success":
      return;
    case "failure":
      throw new Bug(`transact failed: ${result.reason} ${result.message}`);
    case "unknown":
      throw new Bug(`transact unknown: ${result.message}`);
    default:
      return assertNever(result);
  }
}

async function prepareTaskWithEvents(store: Store): Promise<void> {
  await putTask(store, {
    projectId: PROJECT_ID,
    id: TASK_ID,
    name: "task-history",
    prompt: "Keep the history of the task",
    status: "queued",
    position: 1,
    dependencies: [],
    reasons: [],
  });
  await putInitialEvents(store, 9999);
}

function eventInput(number: number): Omit<TaskEventRecord, "number"> {
  return {
    projectId: PROJECT_ID,
    taskId: TASK_ID,
    at: 1000 + number,
    by: { kind: "automatic" },
    type: "status_changed",
    testException: false,
  };
}

function getEvent(store: Store, number: number): TaskEventRecord | undefined {
  const result = store.get(taskEventKind, [PROJECT_ID, TASK_ID, String(number)]);
  return result.found ? result.item : undefined;
}

function getTask(store: Store): TaskRecord {
  const result = store.get(taskKind, [PROJECT_ID, TASK_ID]);
  if (!result.found) {
    throw new Bug("the task is absent");
  }
  return result.item;
}

test("DAT-42: 10000 events are all there", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-task-history-"));
  const store = await openTestStore(stateDirectory);
  try {
    await prepareTaskWithEvents(store);

    const result = await appendTaskEvent(store, eventInput(10000));
    expect(result).toEqual({ kind: "success", value: 10000 });

    const events = store
      .list(taskEventKind)
      .filter((stored) => stored.value.projectId === PROJECT_ID && stored.value.taskId === TASK_ID);
    expect(events.length).toBe(10000);
    expect(getEvent(store, 1)).toBeDefined();
    expect(getEvent(store, 2)?.testException).toBe(true);
    expect(getEvent(store, 10000)).toBeDefined();
    expect(getTask(store).historyCut).toBeUndefined();
  } finally {
    await store.close();
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-43: one more deletes the oldest but not a test exception", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-task-history-cut-"));
  const store = await openTestStore(stateDirectory);
  try {
    await prepareTaskWithEvents(store);

    expect(await appendTaskEvent(store, eventInput(10000))).toEqual({
      kind: "success",
      value: 10000,
    });
    expect(await appendTaskEvent(store, eventInput(10001))).toEqual({
      kind: "success",
      value: 10001,
    });
    expect(getEvent(store, 1)).toBeUndefined();
    expect(getEvent(store, 2)).toBeDefined();
    expect(getTask(store).historyCut).toBe(true);

    expect(await appendTaskEvent(store, eventInput(10002))).toEqual({
      kind: "success",
      value: 10002,
    });
    expect(getEvent(store, 3)).toBeUndefined();
    expect(getEvent(store, 2)).toBeDefined();
  } finally {
    await store.close();
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
