import { assertNever } from "../shared/bug";
import type { ChangeAnswer } from "../shared/link/change-answer";
import { type Found, failure, type Outcome, success } from "../shared/outcome";
import type { Ended, OperationRecord } from "./operation-record";

export type RecordedChangeRequest = {
  readonly op: string;
  readonly method: string;
  readonly params: unknown;
};

const NOT_KNOWN_AFTER_EXAMINE = "It is not known if the change occurred.";

const runningByRecord = new WeakMap<OperationRecord, Map<string, Promise<Outcome<ChangeAnswer>>>>();

function runningFor(record: OperationRecord): Map<string, Promise<Outcome<ChangeAnswer>>> {
  let running = runningByRecord.get(record);
  if (running === undefined) {
    running = new Map<string, Promise<Outcome<ChangeAnswer>>>();
    runningByRecord.set(record, running);
  }
  return running;
}

function notKnown(message: string): Outcome<ChangeAnswer> {
  return success({ state: "not_known", message });
}

function answerFromEnded(ended: Ended): Outcome<ChangeAnswer> {
  if (ended.ok) {
    return success({ state: "done", result: ended.result });
  }
  return failure("refused", ended.message);
}

async function runNew(
  record: OperationRecord,
  request: RecordedChangeRequest,
  act: () => Promise<Outcome<unknown>>,
  running: Map<string, Promise<Outcome<ChangeAnswer>>>,
): Promise<Outcome<ChangeAnswer>> {
  try {
    const acted = await act();
    switch (acted.kind) {
      case "success": {
        const ended = record.end(request.op, { ok: true, result: acted.value });
        if (ended.kind === "failure") {
          return notKnown(ended.message);
        }
        return success({ state: "done", result: acted.value });
      }
      case "failure": {
        const ended = record.end(request.op, { ok: false, message: acted.message });
        if (ended.kind === "failure") {
          return notKnown(ended.message);
        }
        return acted;
      }
      case "unknown":
        return notKnown(acted.message);
      default:
        return assertNever(acted);
    }
  } finally {
    running.delete(request.op);
  }
}

async function runOpen(
  record: OperationRecord,
  request: RecordedChangeRequest,
  examine: () => Promise<Outcome<Found<unknown>>>,
  running: Map<string, Promise<Outcome<ChangeAnswer>>>,
): Promise<Outcome<ChangeAnswer>> {
  try {
    const examined = await examine();
    switch (examined.kind) {
      case "success": {
        if (!examined.value.found) {
          return notKnown(NOT_KNOWN_AFTER_EXAMINE);
        }
        const ended = record.end(request.op, { ok: true, result: examined.value.item });
        if (ended.kind === "failure") {
          return notKnown(ended.message);
        }
        return success({ state: "done", result: examined.value.item });
      }
      case "failure":
      case "unknown":
        return notKnown(NOT_KNOWN_AFTER_EXAMINE);
      default:
        return assertNever(examined);
    }
  } finally {
    running.delete(request.op);
  }
}

export async function runRecordedChange(
  record: OperationRecord,
  request: RecordedChangeRequest,
  examine: () => Promise<Outcome<Found<unknown>>>,
  act: () => Promise<Outcome<unknown>>,
): Promise<Outcome<ChangeAnswer>> {
  const begun = record.begin(request.op, request.method, request.params);
  if (begun.kind !== "success") {
    return begun;
  }
  const running = runningFor(record);
  const alreadyRunning = running.get(request.op);
  if (alreadyRunning !== undefined) {
    return await alreadyRunning;
  }
  switch (begun.value.seen) {
    case "ended":
      return answerFromEnded(begun.value.ended);
    case "new": {
      const promise = runNew(record, request, act, running);
      running.set(request.op, promise);
      return await promise;
    }
    case "open": {
      const promise = runOpen(record, request, examine, running);
      running.set(request.op, promise);
      return await promise;
    }
    default:
      return assertNever(begun.value);
  }
}
