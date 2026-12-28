import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { OPERATION, type StoredOperation } from "../../shared/records/operation";
import type { Store } from "./store";

type OperationRequest = {
  id: string;
  method: string;
  object: string;
  paramsHash: string;
};

type RunningEntry = {
  readonly method: string;
  readonly paramsHash: string;
  readonly promise: Promise<Outcome<unknown>>;
};

const runningByStore = new WeakMap<Store, Map<string, RunningEntry>>();

function reusedIdentifier(): Outcome<never, "operation_id_reused"> {
  return failure(
    "operation_id_reused",
    "the operation identifier belongs to a different operation",
  );
}

function storedOutcome<T>(record: StoredOperation): Outcome<T> {
  switch (record.state) {
    case "success":
      return success(record.result as T);
    case "failure":
      return failure(record.reason ?? "", record.message ?? "", record.externalText);
    case "not_known":
      return unknown(record.cause ?? "interrupted", record.message ?? "", record.externalText);
    case "intended":
      return unknown("interrupted", "the controller stopped during the operation");
    default:
      return assertNever(record.state);
  }
}

async function performOperation<T>(
  store: Store,
  clock: Clock,
  request: OperationRequest,
  action: () => Promise<Outcome<T>>,
): Promise<Outcome<T>> {
  const startedAt = clock.now();
  const base = {
    id: request.id,
    method: request.method,
    object: request.object,
    paramsHash: request.paramsHash,
    startedAt,
  };
  const intention: StoredOperation = { ...base, state: "intended" };
  const wroteIntention = await store.put(OPERATION, intention);
  if (wroteIntention.kind !== "success") {
    return wroteIntention;
  }

  const outcome = await action();
  const endedAt = clock.now();
  let record: StoredOperation;
  switch (outcome.kind) {
    case "success":
      // The result of an action is JSON data.
      record = { ...base, state: "success", endedAt, result: outcome.value };
      break;
    case "failure":
      record = {
        ...base,
        state: "failure",
        endedAt,
        reason: outcome.reason,
        message: outcome.message,
        ...(outcome.externalText === undefined ? {} : { externalText: outcome.externalText }),
      };
      break;
    case "unknown":
      record = {
        ...base,
        state: "not_known",
        endedAt,
        cause: outcome.cause,
        message: outcome.message,
        ...(outcome.externalText === undefined ? {} : { externalText: outcome.externalText }),
      };
      break;
    default:
      return assertNever(outcome);
  }

  const wroteOutcome = await store.put(OPERATION, record);
  if (wroteOutcome.kind !== "success") {
    return unknown("interrupted", "the result of the operation could not be saved");
  }
  return outcome;
}

export function runOperation<T>(
  store: Store,
  clock: Clock,
  request: OperationRequest,
  action: () => Promise<Outcome<T>>,
): Promise<Outcome<T>> {
  const running = runningByStore.get(store);
  const inFlight = running?.get(request.id);
  if (inFlight !== undefined) {
    if (inFlight.method !== request.method || inFlight.paramsHash !== request.paramsHash) {
      return Promise.resolve(reusedIdentifier());
    }
    return inFlight.promise as Promise<Outcome<T>>;
  }

  const stored = store.get(OPERATION, [request.id]);
  if (stored.found) {
    const record = stored.item;
    if (record.method !== request.method || record.paramsHash !== request.paramsHash) {
      return Promise.resolve(reusedIdentifier());
    }
    if (record.state === "intended") {
      return Promise.resolve(unknown("interrupted", "the controller stopped during the operation"));
    }
    return Promise.resolve(storedOutcome<T>(record));
  }

  const storeRunning = running ?? new Map<string, RunningEntry>();
  if (running === undefined) {
    runningByStore.set(store, storeRunning);
  }
  const promise = performOperation(store, clock, request, action);
  const entry: RunningEntry = {
    method: request.method,
    paramsHash: request.paramsHash,
    promise: promise as Promise<Outcome<unknown>>,
  };
  storeRunning.set(request.id, entry);
  void promise.then(
    () => {
      if (storeRunning.get(request.id) === entry) {
        storeRunning.delete(request.id);
      }
    },
    () => {
      if (storeRunning.get(request.id) === entry) {
        storeRunning.delete(request.id);
      }
    },
  );
  return promise;
}
