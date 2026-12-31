import { createHash } from "node:crypto";
import type { CallContext } from "../../shared/api/method";
import { assertNever, Bug } from "../../shared/bug";
import { ERROR_CODES, type ErrorCode } from "../../shared/errors/error-codes";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { OPERATION, type StoredOperation } from "../../shared/records/operation";
import type { Controller } from "../components/start-controller";
import { runOperation } from "../store/run-operation";
import type { Store } from "../store/store";
import { type Handler, withCode } from "./call-target";

const ABSENT_ID_MESSAGE = "The change has no operation identifier.";
const REUSED_ID_MESSAGE = "The operation identifier belongs to a different operation.";
const INTERRUPTED_MESSAGE = "The controller stopped during the operation.";

const SAME_CODES: Record<string, ErrorCode> = Object.fromEntries(
  Object.keys(ERROR_CODES).map((code) => [code, code as ErrorCode]),
);

const OBJECT_FIELDS = ["id", "workspaceId", "projectId"] as const;

type RunningEntry = {
  readonly method: string;
  readonly paramsHash: string;
};

const runningByStore = new WeakMap<Store, Map<string, RunningEntry>>();

function runningFor(store: Store): Map<string, RunningEntry> {
  const current = runningByStore.get(store);
  if (current !== undefined) {
    return current;
  }
  const created = new Map<string, RunningEntry>();
  runningByStore.set(store, created);
  return created;
}

function reusedIdentifier(): Outcome<never, "operation-id-reused"> {
  return failure("operation-id-reused", REUSED_ID_MESSAGE);
}

function sortedJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortedJsonValue);
  }
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortedJsonValue(record[key]);
    }
    return sorted;
  }
  return value;
}

function paramsHash(params: unknown): string {
  const text = JSON.stringify(sortedJsonValue(params));
  if (text === undefined) {
    throw new Bug("The parameters of a change are not JSON data.");
  }
  return createHash("sha256").update(text).digest("hex");
}

function objectOf(params: unknown): string {
  if (typeof params !== "object" || params === null || Array.isArray(params)) {
    return "";
  }
  const record = params as Record<string, unknown>;
  for (const field of OBJECT_FIELDS) {
    const value = record[field];
    if (typeof value === "string") {
      return value;
    }
  }
  return "";
}

async function writeNotKnown(
  controller: Controller,
  record: StoredOperation,
): Promise<Outcome<unknown, ErrorCode>> {
  const written = await controller.store.put(OPERATION, {
    ...record,
    state: "not_known",
    endedAt: controller.clock.now(),
    cause: "interrupted",
    message: INTERRUPTED_MESSAGE,
  });
  if (written.kind !== "success") {
    return withCode(written, SAME_CODES);
  }
  return unknown("interrupted", INTERRUPTED_MESSAGE);
}

async function deleteIntendedRecord(
  controller: Controller,
  id: string,
): Promise<Outcome<true, ErrorCode>> {
  const deleted = await controller.store.transact((tx) => {
    tx.delete({ kind: OPERATION.name, parts: [id] });
    return success(true);
  });
  if (deleted.kind !== "success") {
    return withCode(deleted, SAME_CODES);
  }
  return success(true);
}

function mapOperationOutcome(outcome: Outcome<unknown>): Outcome<unknown, ErrorCode> {
  if (outcome.kind === "failure" && outcome.reason === "operation_id_reused") {
    return reusedIdentifier();
  }
  return withCode(outcome, SAME_CODES);
}

async function runThroughOperation(
  controller: Controller,
  request: { id: string; method: string; object: string; paramsHash: string },
  handler: Handler,
  params: unknown,
  context: CallContext,
): Promise<Outcome<unknown, ErrorCode>> {
  const running = runningFor(controller.store);
  const active = running.get(request.id);
  if (active !== undefined) {
    if (active.method !== request.method || active.paramsHash !== request.paramsHash) {
      return reusedIdentifier();
    }
    const outcome = await runOperation(controller.store, controller.clock, request, () =>
      handler.run(params, context),
    );
    return mapOperationOutcome(outcome);
  }
  const entry: RunningEntry = {
    method: request.method,
    paramsHash: request.paramsHash,
  };
  running.set(request.id, entry);
  try {
    const outcome = await runOperation(controller.store, controller.clock, request, () =>
      handler.run(params, context),
    );
    return mapOperationOutcome(outcome);
  } finally {
    if (running.get(request.id) === entry) {
      running.delete(request.id);
    }
  }
}

export async function runChange(
  controller: Controller,
  method: string,
  params: unknown,
  context: CallContext,
  handler: Handler,
): Promise<Outcome<unknown, ErrorCode>> {
  const id = context.operation;
  if (id === undefined) {
    return failure("operation-id-absent", ABSENT_ID_MESSAGE);
  }
  const request = {
    id,
    method,
    object: objectOf(params),
    paramsHash: paramsHash(params),
  };
  const running = runningFor(controller.store);
  const active = running.get(id);
  if (active !== undefined) {
    if (active.method !== method || active.paramsHash !== request.paramsHash) {
      return reusedIdentifier();
    }
    return runThroughOperation(controller, request, handler, params, context);
  }
  const stored = controller.store.get(OPERATION, [id]);
  if (stored.found) {
    const record = stored.item;
    if (record.method !== method || record.paramsHash !== request.paramsHash) {
      return reusedIdentifier();
    }
    if (record.state !== "intended") {
      return runThroughOperation(controller, request, handler, params, context);
    }
    if (handler.examine === undefined) {
      return writeNotKnown(controller, record);
    }
    const examined = await handler.examine(params, context);
    switch (examined.kind) {
      case "success": {
        if (examined.value.found) {
          const written = await controller.store.put(OPERATION, {
            ...record,
            state: "success",
            endedAt: controller.clock.now(),
            result: examined.value.item,
          });
          if (written.kind !== "success") {
            return withCode(written, SAME_CODES);
          }
          return success(examined.value.item);
        }
        const deleted = await deleteIntendedRecord(controller, id);
        if (deleted.kind !== "success") {
          return deleted;
        }
        return runThroughOperation(controller, request, handler, params, context);
      }
      case "failure":
      case "unknown":
        return writeNotKnown(controller, record);
      default:
        return assertNever(examined);
    }
  }
  return runThroughOperation(controller, request, handler, params, context);
}
