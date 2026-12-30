import { createHash } from "node:crypto";
import { assertNever } from "../../shared/bug";
import type { GateRules } from "../../shared/gate-rules";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { gateReplacement } from "../../shared/records/gate-replacement";
import { workspaceNames } from "../data-model/object-names";
import { runOperation } from "../store/run-operation";
import type { Store } from "../store/store";
import { GATE_OFFSET } from "./gate-container";
import {
  type ReplacementDeps,
  type ReplacementInput,
  replaceGate,
  rollBack,
} from "./gate-replacement";
import { type GateState, probeGate, readGateState } from "./probe-gate";
import { addressAt } from "./workspace-network";

const ENDED_DURING_REPLACEMENT = "the controller ended during the replacement";

function nameInUse(name: string): Outcome<never, string> {
  return failure(
    "name_in_use",
    `${name}: a container with this name belongs to a different workspace`,
  );
}

function sameRules(rulesText: string | undefined, rules: GateRules): boolean {
  if (rulesText === undefined) {
    return false;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rulesText);
  } catch {
    return false;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return false;
  }
  const record = parsed as Record<string, unknown>;
  if (rules.mode === "public") {
    return record.mode === "public" && Object.keys(record).length === 1;
  }
  if (record.mode !== "allowlist" || !Array.isArray(record.allow)) {
    return false;
  }
  if (record.allow.length !== rules.allow.length) {
    return false;
  }
  return record.allow.every((entry, index) => entry === rules.allow[index]);
}

async function deleteGateReplacement(
  store: Store,
  workspaceId: string,
): Promise<Outcome<true, string>> {
  const deleted = await store.transact((tx): Outcome<true, never> => {
    tx.delete({ kind: gateReplacement.name, parts: [workspaceId] });
    return success(true);
  });
  switch (deleted.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(deleted.reason, deleted.message, deleted.externalText);
    case "unknown":
      return unknown(deleted.cause, deleted.message, deleted.externalText);
    default:
      return assertNever(deleted);
  }
}

function inputOf(record: {
  workspaceId: string;
  projectId: string;
  network: string;
  subnet: string;
  image: string;
  newRules: GateRules;
  oldRules: GateRules;
}): ReplacementInput {
  return {
    workspaceId: record.workspaceId,
    projectId: record.projectId,
    network: record.network,
    subnet: record.subnet,
    image: record.image,
    newRules: record.newRules,
    oldRules: record.oldRules,
  };
}

async function changeObject(deps: ReplacementDeps, args: string[]): Promise<Outcome<true, string>> {
  const changed = await deps.engine.change(args);
  switch (changed.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(changed.reason, changed.message, changed.externalText);
    case "unknown":
      return unknown(changed.cause, changed.message, changed.externalText);
    default:
      return assertNever(changed);
  }
}

async function completeReplacement(
  store: Store,
  deps: ReplacementDeps,
  input: ReplacementInput,
  oldState: GateState | undefined,
  newState: GateState,
  names: ReturnType<typeof workspaceNames>,
): Promise<Outcome<true, string>> {
  if (oldState !== undefined) {
    if (newState.labels["manamurl.workspace"] !== input.workspaceId) {
      return nameInUse(names.newGate);
    }
    if (oldState.labels["manamurl.workspace"] !== input.workspaceId) {
      return nameInUse(names.gate);
    }
    if (oldState.running) {
      const stopped = await changeObject(deps, ["stop", "--time", "2", names.gate]);
      switch (stopped.kind) {
        case "failure":
        case "unknown":
          return stopped;
        case "success":
          break;
        default:
          return assertNever(stopped);
      }
    }
    const removed = await changeObject(deps, ["rm", names.gate]);
    switch (removed.kind) {
      case "failure":
      case "unknown":
        return removed;
      case "success":
        break;
      default:
        return assertNever(removed);
    }
  } else if (newState.labels["manamurl.workspace"] !== input.workspaceId) {
    return nameInUse(names.newGate);
  }

  const renamed = await changeObject(deps, ["rename", names.newGate, names.gate]);
  switch (renamed.kind) {
    case "failure":
    case "unknown":
      return renamed;
    case "success":
      break;
    default:
      return assertNever(renamed);
  }
  return await deleteGateReplacement(store, input.workspaceId);
}

async function rollBackReplacement(
  store: Store,
  deps: ReplacementDeps,
  input: ReplacementInput,
): Promise<Outcome<true, string>> {
  const rolled = await rollBack(deps, input);
  switch (rolled.kind) {
    case "success": {
      const deleted = await deleteGateReplacement(store, input.workspaceId);
      switch (deleted.kind) {
        case "failure":
        case "unknown":
          return deleted;
        case "success":
          break;
        default:
          return assertNever(deleted);
      }
      await deps.notify({
        workspaceId: input.workspaceId,
        cause: ENDED_DURING_REPLACEMENT,
        rulesInEffect: input.oldRules,
      });
      return success(true);
    }
    case "failure":
      await deps.notify({
        workspaceId: input.workspaceId,
        cause: ENDED_DURING_REPLACEMENT,
        rulesInEffect: undefined,
      });
      return failure(rolled.reason, rolled.message, rolled.externalText);
    case "unknown":
      return unknown(rolled.cause, rolled.message, rolled.externalText);
    default:
      return assertNever(rolled);
  }
}

export async function startReplacement(
  store: Store,
  deps: ReplacementDeps,
  operationId: string,
  input: ReplacementInput,
): Promise<Outcome<true, string>> {
  const paramsHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  return await runOperation(
    store,
    deps.clock,
    {
      id: operationId,
      method: "gate.replace",
      object: input.workspaceId,
      paramsHash,
    },
    async (): Promise<Outcome<true, string>> => {
      const put = await store.put(gateReplacement, {
        workspaceId: input.workspaceId,
        operationId,
        projectId: input.projectId,
        network: input.network,
        subnet: input.subnet,
        image: input.image,
        newRules: input.newRules,
        oldRules: input.oldRules,
        startedAt: deps.clock.now(),
      });
      switch (put.kind) {
        case "failure":
          return failure(put.reason, put.message, put.externalText);
        case "unknown":
          return unknown(put.cause, put.message, put.externalText);
        case "success":
          break;
        default:
          return assertNever(put);
      }

      const replaced = await replaceGate(deps, input);
      switch (replaced.kind) {
        case "unknown":
          return unknown(replaced.cause, replaced.message, replaced.externalText);
        case "success":
        case "failure": {
          const deleted = await deleteGateReplacement(store, input.workspaceId);
          switch (deleted.kind) {
            case "failure":
            case "unknown":
              return deleted;
            case "success":
              return replaced;
            default:
              return assertNever(deleted);
          }
        }
        default:
          return assertNever(replaced);
      }
    },
  );
}

export async function resumeReplacement(
  store: Store,
  deps: ReplacementDeps,
  workspaceId: string,
): Promise<Outcome<true, string>> {
  const stored = store.get(gateReplacement, [workspaceId]);
  if (!stored.found) {
    return success(true);
  }
  const record = stored.item;
  const input = inputOf(record);
  const names = workspaceNames(workspaceId);
  const address = addressAt(input.subnet, GATE_OFFSET);

  const oldRead = await readGateState(deps.engine, names.gate, input.network);
  switch (oldRead.kind) {
    case "failure":
      return failure(oldRead.reason, oldRead.message, oldRead.externalText);
    case "unknown":
      return unknown(oldRead.cause, oldRead.message, oldRead.externalText);
    case "success":
      break;
    default:
      return assertNever(oldRead);
  }
  const oldState = oldRead.value.found ? oldRead.value.item : undefined;

  const newRead = await readGateState(deps.engine, names.newGate, input.network);
  switch (newRead.kind) {
    case "failure":
      return failure(newRead.reason, newRead.message, newRead.externalText);
    case "unknown":
      return unknown(newRead.cause, newRead.message, newRead.externalText);
    case "success":
      break;
    default:
      return assertNever(newRead);
  }
  const newState = newRead.value.found ? newRead.value.item : undefined;

  if (oldState !== undefined && oldState.labels["manamurl.workspace"] !== input.workspaceId) {
    return nameInUse(names.gate);
  }
  if (newState !== undefined && newState.labels["manamurl.workspace"] !== input.workspaceId) {
    return nameInUse(names.newGate);
  }

  if (newState !== undefined && newState.address === address) {
    const probed = await probeGate(deps.engine, names.newGate, input.network, address);
    switch (probed.kind) {
      case "success":
        return await completeReplacement(store, deps, input, oldState, newState, names);
      case "unknown":
        return unknown(probed.cause, probed.message, probed.externalText);
      case "failure":
        if (probed.reason !== "no_answer") {
          return failure(probed.reason, probed.message, probed.externalText);
        }
        break;
      default:
        return assertNever(probed);
    }
  }

  if (oldState !== undefined && newState === undefined && oldState.address === address) {
    const probedOld = await probeGate(deps.engine, names.gate, input.network, address);
    switch (probedOld.kind) {
      case "success": {
        if (
          sameRules(oldState.rules, input.newRules) ||
          sameRules(oldState.rules, input.oldRules)
        ) {
          return await deleteGateReplacement(store, input.workspaceId);
        }
        break;
      }
      case "unknown":
        return unknown(probedOld.cause, probedOld.message, probedOld.externalText);
      case "failure":
        break;
      default:
        return assertNever(probedOld);
    }
  }

  return await rollBackReplacement(store, deps, input);
}
