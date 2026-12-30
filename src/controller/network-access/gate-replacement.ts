import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { GateRules } from "../../shared/gate-rules";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostEngine } from "../containers/host-engine";
import type { Audit } from "../containers/startup-sequence";
import { workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import { createGate, GATE_OFFSET, type GateReason, NEW_GATE_OFFSET } from "./gate-container";
import { probeGate, readGateState } from "./probe-gate";
import { addressAt } from "./workspace-network";

export type GateNotice = {
  workspaceId: string;
  cause: string;
  rulesInEffect: GateRules | undefined;
};

export type ReplacementReason =
  GateReason | "audit_failed" | "no_answer" | "time_limit" | "no_gate";

export type ReplacementDeps = {
  engine: HostEngine;
  audit: Audit;
  clock: Clock;
  notify: (notice: GateNotice) => Promise<Outcome<true, string>>;
};

export type ReplacementInput = {
  workspaceId: string;
  projectId: string;
  network: string;
  subnet: string;
  image: string;
  newRules: GateRules;
  oldRules: GateRules;
};

const PROBE_INTERVAL_MS = 500;
// EGR-53
const REPLACEMENT_LIMIT_MS = 30_000;
const ROLLBACK_PROBE_INTERVAL_MS = 500;
const ROLLBACK_PROBE_LIMIT_MS = 10_000;
const NO_GATE_MESSAGE = "the old gate does not answer";

type CancelControl = {
  cancelled: boolean;
  cancels: Set<() => void>;
};

function makeCancelControl(): CancelControl {
  return { cancelled: false, cancels: new Set() };
}

function wait(clock: Clock, ms: number, control?: CancelControl): Promise<void> {
  if (control?.cancelled === true) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const entry = { cancel: () => {} };
    const finish = () => {
      if (settled) {
        return;
      }
      settled = true;
      if (control !== undefined) {
        control.cancels.delete(entry.cancel);
      }
      resolve();
    };
    const cancelTimer = clock.after(ms, finish);
    entry.cancel = () => {
      cancelTimer();
      finish();
    };
    if (control !== undefined) {
      if (control.cancelled) {
        entry.cancel();
        return;
      }
      control.cancels.add(entry.cancel);
    }
  });
}

function cancelledResult(
  control: CancelControl | undefined,
): Outcome<true, ReplacementReason> | undefined {
  if (control?.cancelled === true) {
    return unknown("interrupted", "the replacement was cancelled");
  }
  return undefined;
}

function workspaceLabelOf(item: unknown): string | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const record = item as Record<string, unknown>;
  const candidates: unknown[] = [record.labels, record.Labels];
  const config = record.Config;
  if (typeof config === "object" && config !== null && !Array.isArray(config)) {
    candidates.push((config as Record<string, unknown>).Labels);
  }
  for (const candidate of candidates) {
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      continue;
    }
    const value = (candidate as Record<string, unknown>)["manamurl.workspace"];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

async function prepareNewGateWith(
  deps: ReplacementDeps,
  input: ReplacementInput,
  control?: CancelControl,
): Promise<Outcome<true, ReplacementReason>> {
  const initial = cancelledResult(control);
  if (initial !== undefined) {
    return initial;
  }
  const names = workspaceNames(input.workspaceId);

  const inspected = await deps.engine.inspect("container", names.newGate);
  const afterInspect = cancelledResult(control);
  if (afterInspect !== undefined) {
    return afterInspect;
  }
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      return inspected;
    case "success": {
      if (inspected.value.found) {
        if (workspaceLabelOf(inspected.value.item) !== input.workspaceId) {
          return failure(
            "name_in_use",
            `${names.newGate}: a container with this name belongs to a different workspace`,
          );
        }
        const stopped = await deps.engine.change(["stop", "--time", "2", names.newGate]);
        const afterStop = cancelledResult(control);
        if (afterStop !== undefined) {
          return afterStop;
        }
        switch (stopped.kind) {
          case "failure":
          case "unknown":
            return stopped;
          case "success":
            break;
          default:
            return assertNever(stopped);
        }
        const removed = await deps.engine.change(["rm", names.newGate]);
        const afterRemove = cancelledResult(control);
        if (afterRemove !== undefined) {
          return afterRemove;
        }
        switch (removed.kind) {
          case "failure":
          case "unknown":
            return removed;
          case "success":
            break;
          default:
            return assertNever(removed);
        }
      }
      break;
    }
    default:
      return assertNever(inspected);
  }

  const created = await createGate(deps.engine, {
    name: names.newGate,
    network: input.network,
    subnet: input.subnet,
    offset: NEW_GATE_OFFSET,
    image: input.image,
    rules: input.newRules,
    labels: workspaceLabels({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      role: "egress",
    }),
  });
  const afterCreate = cancelledResult(control);
  if (afterCreate !== undefined) {
    return afterCreate;
  }
  switch (created.kind) {
    case "failure":
    case "unknown":
      return created;
    case "success":
      break;
    default:
      return assertNever(created);
  }

  const audited = await deps.audit([{ name: names.newGate, role: "egress" }]);
  const afterAudit = cancelledResult(control);
  if (afterAudit !== undefined) {
    return afterAudit;
  }
  switch (audited.kind) {
    case "failure":
    case "unknown":
      return audited;
    case "success":
      break;
    default:
      return assertNever(audited);
  }

  const address = addressAt(input.subnet, NEW_GATE_OFFSET);
  while (true) {
    const beforeProbe = cancelledResult(control);
    if (beforeProbe !== undefined) {
      return beforeProbe;
    }
    const probed = await probeGate(deps.engine, names.newGate, input.network, address);
    const afterProbe = cancelledResult(control);
    if (afterProbe !== undefined) {
      return afterProbe;
    }
    switch (probed.kind) {
      case "success":
        return success(true);
      case "unknown":
        return probed;
      case "failure": {
        if (probed.reason !== "no_answer") {
          return probed;
        }
        break;
      }
      default:
        return assertNever(probed);
    }
    await wait(deps.clock, PROBE_INTERVAL_MS, control);
    const afterWait = cancelledResult(control);
    if (afterWait !== undefined) {
      return afterWait;
    }
  }
}

export async function prepareNewGate(
  deps: ReplacementDeps,
  input: ReplacementInput,
): Promise<Outcome<true, ReplacementReason>> {
  return await prepareNewGateWith(deps, input);
}

async function readGateLabel(
  deps: ReplacementDeps,
  name: string,
  network: string,
): Promise<Outcome<string | undefined, ReplacementReason>> {
  const read = await readGateState(deps.engine, name, network);
  switch (read.kind) {
    case "failure":
      return failure("no_gate", read.message, read.externalText);
    case "unknown":
      return unknown(read.cause, read.message, read.externalText);
    case "success":
      return success(read.value.found ? read.value.item.labels["manamurl.workspace"] : undefined);
    default:
      return assertNever(read);
  }
}

async function requireChange(
  deps: ReplacementDeps,
  args: string[],
): Promise<Outcome<true, ReplacementReason>> {
  const changed = await deps.engine.change(args);
  switch (changed.kind) {
    case "success":
      return success(true);
    case "failure":
      return changed;
    case "unknown":
      return changed;
    default:
      return assertNever(changed);
  }
}

async function switchGatesWith(
  deps: ReplacementDeps,
  input: ReplacementInput,
  control?: CancelControl,
): Promise<Outcome<true, ReplacementReason>> {
  const initial = cancelledResult(control);
  if (initial !== undefined) {
    return initial;
  }
  const names = workspaceNames(input.workspaceId);
  const address = addressAt(input.subnet, GATE_OFFSET);

  const oldLabel = await readGateLabel(deps, names.gate, input.network);
  const afterOldLabel = cancelledResult(control);
  if (afterOldLabel !== undefined) {
    return afterOldLabel;
  }
  switch (oldLabel.kind) {
    case "failure":
    case "unknown":
      return oldLabel;
    case "success":
      if (oldLabel.value !== input.workspaceId) {
        return failure(
          "name_in_use",
          `${names.gate}: a container with this name belongs to a different workspace`,
        );
      }
      break;
    default:
      return assertNever(oldLabel);
  }
  const newLabel = await readGateLabel(deps, names.newGate, input.network);
  const afterNewLabel = cancelledResult(control);
  if (afterNewLabel !== undefined) {
    return afterNewLabel;
  }
  switch (newLabel.kind) {
    case "failure":
    case "unknown":
      return newLabel;
    case "success":
      if (newLabel.value !== input.workspaceId) {
        return failure(
          "name_in_use",
          `${names.newGate}: a container with this name belongs to a different workspace`,
        );
      }
      break;
    default:
      return assertNever(newLabel);
  }

  const commands: string[][] = [
    ["network", "disconnect", input.network, names.gate],
    ["network", "disconnect", input.network, names.newGate],
    ["network", "connect", "--ip", address, input.network, names.newGate],
  ];
  for (const args of commands) {
    const changed = await requireChange(deps, args);
    const afterChange = cancelledResult(control);
    if (afterChange !== undefined) {
      return afterChange;
    }
    switch (changed.kind) {
      case "success":
        break;
      case "failure":
      case "unknown":
        return changed;
      default:
        return assertNever(changed);
    }
  }

  let answered = false;
  while (!answered) {
    const beforeProbe = cancelledResult(control);
    if (beforeProbe !== undefined) {
      return beforeProbe;
    }
    const probed = await probeGate(deps.engine, names.newGate, input.network, address);
    const afterProbe = cancelledResult(control);
    if (afterProbe !== undefined) {
      return afterProbe;
    }
    switch (probed.kind) {
      case "success":
        answered = true;
        break;
      case "unknown":
        return probed;
      case "failure": {
        if (probed.reason !== "no_answer") {
          return probed;
        }
        await wait(deps.clock, PROBE_INTERVAL_MS, control);
        const afterWait = cancelledResult(control);
        if (afterWait !== undefined) {
          return afterWait;
        }
        break;
      }
      default:
        return assertNever(probed);
    }
  }

  const stopped = await requireChange(deps, ["stop", "--time", "2", names.gate]);
  const afterStop = cancelledResult(control);
  if (afterStop !== undefined) {
    return afterStop;
  }
  switch (stopped.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return stopped;
    default:
      return assertNever(stopped);
  }
  const removed = await requireChange(deps, ["rm", names.gate]);
  const afterRemove = cancelledResult(control);
  if (afterRemove !== undefined) {
    return afterRemove;
  }
  switch (removed.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return removed;
    default:
      return assertNever(removed);
  }

  const renamed = await requireChange(deps, ["rename", names.newGate, names.gate]);
  const afterRename = cancelledResult(control);
  if (afterRename !== undefined) {
    return afterRename;
  }
  switch (renamed.kind) {
    case "success":
      return success(true);
    case "failure":
    case "unknown":
      return renamed;
    default:
      return assertNever(renamed);
  }
}

export async function switchGates(
  deps: ReplacementDeps,
  input: ReplacementInput,
): Promise<Outcome<true, ReplacementReason>> {
  return await switchGatesWith(deps, input);
}

async function changeForRollBack(
  deps: ReplacementDeps,
  args: string[],
): Promise<Outcome<true, "no_gate" | "name_in_use">> {
  const changed = await deps.engine.change(args);
  switch (changed.kind) {
    case "success":
      return success(true);
    case "unknown":
      return unknown(changed.cause, changed.message, changed.externalText);
    case "failure":
      if (changed.reason === "name_in_use") {
        return failure("name_in_use", changed.message, changed.externalText);
      }
      return failure("no_gate", NO_GATE_MESSAGE);
    default:
      return assertNever(changed);
  }
}

async function probeOldGate(
  deps: ReplacementDeps,
  gate: string,
  network: string,
  address: string,
): Promise<Outcome<true, "no_gate" | "name_in_use">> {
  const deadline = deps.clock.now() + ROLLBACK_PROBE_LIMIT_MS;
  while (true) {
    const probed = await probeGate(deps.engine, gate, network, address);
    switch (probed.kind) {
      case "success":
        return success(true);
      case "unknown":
        return unknown(probed.cause, probed.message, probed.externalText);
      case "failure":
        if (probed.reason !== "no_answer") {
          return failure("no_gate", NO_GATE_MESSAGE);
        }
        break;
      default:
        return assertNever(probed);
    }
    const remaining = deadline - deps.clock.now();
    if (remaining <= 0) {
      return failure("no_gate", NO_GATE_MESSAGE);
    }
    await wait(deps.clock, Math.min(ROLLBACK_PROBE_INTERVAL_MS, remaining));
    if (deps.clock.now() >= deadline) {
      return failure("no_gate", NO_GATE_MESSAGE);
    }
  }
}

export async function rollBack(
  deps: ReplacementDeps,
  input: ReplacementInput,
): Promise<Outcome<true, "no_gate" | "name_in_use">> {
  const names = workspaceNames(input.workspaceId);
  const address = addressAt(input.subnet, GATE_OFFSET);

  const oldRead = await readGateState(deps.engine, names.gate, input.network);
  switch (oldRead.kind) {
    case "failure":
      return failure("no_gate", NO_GATE_MESSAGE);
    case "unknown":
      return unknown(oldRead.cause, oldRead.message, oldRead.externalText);
    case "success":
      break;
    default:
      return assertNever(oldRead);
  }
  const newRead = await readGateState(deps.engine, names.newGate, input.network);
  switch (newRead.kind) {
    case "failure":
      return failure("no_gate", NO_GATE_MESSAGE);
    case "unknown":
      return unknown(newRead.cause, newRead.message, newRead.externalText);
    case "success":
      break;
    default:
      return assertNever(newRead);
  }

  if (!oldRead.value.found) {
    return failure("no_gate", NO_GATE_MESSAGE);
  }
  const oldState = oldRead.value.item;
  const newState = newRead.value.found ? newRead.value.item : undefined;

  if (oldState.labels["manamurl.workspace"] !== input.workspaceId) {
    return failure(
      "name_in_use",
      `${names.gate}: a container with this name belongs to a different workspace`,
    );
  }
  if (newState !== undefined && newState.labels["manamurl.workspace"] !== input.workspaceId) {
    return failure(
      "name_in_use",
      `${names.newGate}: a container with this name belongs to a different workspace`,
    );
  }

  if (newState !== undefined && newState.address === address) {
    const disconnected = await changeForRollBack(deps, [
      "network",
      "disconnect",
      input.network,
      names.newGate,
    ]);
    if (disconnected.kind !== "success") {
      return disconnected;
    }
  }

  if (oldState.address !== address) {
    const connected = await changeForRollBack(deps, [
      "network",
      "connect",
      "--ip",
      address,
      input.network,
      names.gate,
    ]);
    if (connected.kind !== "success") {
      return connected;
    }
  }

  if (!oldState.running) {
    const started = await changeForRollBack(deps, ["start", names.gate]);
    if (started.kind !== "success") {
      return started;
    }
  }

  const probed = await probeOldGate(deps, names.gate, input.network, address);
  if (probed.kind !== "success") {
    return probed;
  }

  if (newState === undefined) {
    return success(true);
  }

  const stopped = await changeForRollBack(deps, ["stop", "--time", "2", names.newGate]);
  if (stopped.kind !== "success") {
    return stopped;
  }
  const removed = await changeForRollBack(deps, ["rm", names.newGate]);
  if (removed.kind !== "success") {
    return removed;
  }
  return success(true);
}

async function tryRenameAgain(
  deps: ReplacementDeps,
  input: ReplacementInput,
): Promise<Outcome<true, ReplacementReason> | undefined> {
  const names = workspaceNames(input.workspaceId);
  const address = addressAt(input.subnet, GATE_OFFSET);
  const oldRead = await readGateState(deps.engine, names.gate, input.network);
  if (oldRead.kind !== "success" || oldRead.value.found) {
    return undefined;
  }
  const newRead = await readGateState(deps.engine, names.newGate, input.network);
  if (newRead.kind !== "success" || !newRead.value.found) {
    return undefined;
  }
  const newState = newRead.value.item;
  if (!newState.running || newState.address !== address) {
    return undefined;
  }
  const probed = await probeGate(deps.engine, names.newGate, input.network, address);
  if (probed.kind !== "success") {
    return undefined;
  }
  const renamed = await deps.engine.change(["rename", names.newGate, names.gate]);
  switch (renamed.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(renamed.reason, renamed.message, renamed.externalText);
    case "unknown":
      return unknown(renamed.cause, renamed.message, renamed.externalText);
    default:
      return assertNever(renamed);
  }
}

export async function replaceGate(
  deps: ReplacementDeps,
  input: ReplacementInput,
): Promise<Outcome<true, ReplacementReason>> {
  const control = makeCancelControl();
  let resolveTimeout: (() => void) | undefined;
  const timeoutPromise = new Promise<"timeout">((resolve) => {
    resolveTimeout = () => resolve("timeout");
  });
  const operation = (async () => {
    const prepared = await prepareNewGateWith(deps, input, control);
    if (prepared.kind !== "success") {
      return prepared;
    }
    return await switchGatesWith(deps, input, control);
  })();
  const cancelTimeout = deps.clock.after(REPLACEMENT_LIMIT_MS, () => {
    control.cancelled = true;
    if (resolveTimeout !== undefined) {
      resolveTimeout();
    }
    for (const cancel of control.cancels) {
      cancel();
    }
  });
  const first: Outcome<true, ReplacementReason> | "timeout" = await Promise.race([
    operation,
    timeoutPromise,
  ]);
  cancelTimeout();
  if (first === "timeout") {
    const cause = "the replacement needs more than 30 seconds";
    const rolled = await rollBack(deps, input);
    await deps.notify({
      workspaceId: input.workspaceId,
      cause,
      rulesInEffect: rolled.kind === "success" ? input.oldRules : undefined,
    });
    return failure("time_limit", cause);
  }
  if (first.kind === "success") {
    return success(true);
  }
  const retried = await tryRenameAgain(deps, input);
  if (retried !== undefined) {
    return retried;
  }
  const rolled = await rollBack(deps, input);
  await deps.notify({
    workspaceId: input.workspaceId,
    cause: first.message,
    rulesInEffect: rolled.kind === "success" ? input.oldRules : undefined,
  });
  return first;
}
