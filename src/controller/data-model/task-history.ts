import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import {
  type TaskEventRecord,
  type TaskRecord,
  taskEventKind,
  taskKind,
} from "../../shared/records/tasks";
import type { Store, StoreRefusal } from "../store/store";

export const TASK_HISTORY_MAXIMUM = 10000; // DAT-42

function belongsToTask(event: TaskEventRecord, projectId: string, taskId: string): boolean {
  return event.projectId === projectId && event.taskId === taskId;
}

export async function appendTaskEvent(
  store: Store,
  event: Omit<TaskEventRecord, "number">,
): Promise<Outcome<number, StoreRefusal | "absent">> {
  let assignedNumber = 0;
  const result = await store.transact((tx) => {
    const taskResult = tx.get(taskKind, [event.projectId, event.taskId]);
    if (!taskResult.found) {
      return failure("absent", `there is no task ${event.taskId}`);
    }
    const allEvents = tx.list(taskEventKind);
    const taskEvents = allEvents
      .map((stored) => stored.value)
      .filter((value) => belongsToTask(value, event.projectId, event.taskId));
    let highest = 0;
    for (const existing of taskEvents) {
      if (existing.number > highest) {
        highest = existing.number;
      }
    }
    const number = highest + 1;
    const nextEvent: TaskEventRecord = { ...event, number };
    tx.put(taskEventKind, nextEvent);
    assignedNumber = number;

    if (taskEvents.length + 1 > TASK_HISTORY_MAXIMUM) {
      let removable: TaskEventRecord | undefined;
      for (const existing of taskEvents) {
        if (existing.testException) {
          continue;
        }
        if (removable === undefined || existing.number < removable.number) {
          removable = existing;
        }
      }
      if (!nextEvent.testException) {
        if (removable === undefined || nextEvent.number < removable.number) {
          removable = nextEvent;
        }
      }
      if (removable !== undefined) {
        tx.delete({ kind: taskEventKind.name, parts: taskEventKind.key(removable) });
      }
      const cutTask: TaskRecord = { ...taskResult.item, historyCut: true };
      tx.put(taskKind, cutTask);
    }
    return success(true);
  });
  switch (result.kind) {
    case "success":
      return success(assignedNumber);
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}
