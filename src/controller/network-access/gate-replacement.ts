import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { GateRules } from "../../shared/gate-rules";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostEngine } from "../containers/host-engine";
import type { Audit } from "../containers/startup-sequence";
import { workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import { createGate, GATE_OFFSET, type GateReason, NEW_GATE_OFFSET } from "./gate-container";
import { type GateState, probeGate, readGateState } from "./probe-gate";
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
const STEP_READ_RETRY_MS = 2000;
const NO_GATE_MESSAGE = "the old gate does not answer";

type CancelControl = {
  cancelled: boolean;
  cancels: Set<() => void>;
  deadline: number;
  unknownReadPending: boolean;
};

function makeCancelControl(deadline: number): CancelControl {
  return { cancelled: false, cancels: new Set(), deadline, unknownReadPending: false };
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

type GateStates = {
  oldGate: GateState | undefined;
  newGate: GateState | undefined;
};

async function readTwoGates(
  deps: ReplacementDeps,
  names: ReturnType<typeof workspaceNames>,
  network: string,
): Promise<Outcome<GateStates, ReplacementReason>> {
  const oldRead = await readGateState(deps.engine, names.gate, network);
  const newRead = await readGateState(deps.engine, names.newGate, network);
  switch (oldRead.kind) {
    case "failure":
      return failure(oldRead.reason as ReplacementReason, oldRead.message, oldRead.externalText);
    case "unknown":
      return unknown(oldRead.cause, oldRead.message, oldRead.externalText);
    case "success":
      break;
    default:
      return assertNever(oldRead);
  }
  switch (newRead.kind) {
    case "failure":
      return failure(newRead.reason as ReplacementReason, newRead.message, newRead.externalText);
    case "unknown":
      return unknown(newRead.cause, newRead.message, newRead.externalText);
    case "success":
      break;
    default:
      return assertNever(newRead);
  }
  return success({
    oldGate: oldRead.value.found ? oldRead.value.item : undefined,
    newGate: newRead.value.found ? newRead.value.item : undefined,
  });
}

async function readTwoGatesWithRetry(
  deps: ReplacementDeps,
  names: ReturnType<typeof workspaceNames>,
  network: string,
  control: CancelControl,
): Promise<Outcome<GateStates, ReplacementReason>> {
  while (true) {
    const read = await readTwoGates(deps, names, network);
    switch (read.kind) {
      case "success":
      case "failure":
        return read;
      case "unknown": {
        if (deps.clock.now() >= control.deadline) {
          return read;
        }
        const remaining = control.deadline - deps.clock.now();
        control.unknownReadPending = true;
        try {
          await wait(deps.clock, Math.min(STEP_READ_RETRY_MS, remaining), control);
        } finally {
          control.unknownReadPending = false;
        }
        if (deps.clock.now() >= control.deadline) {
          return read;
        }
        break;
      }
      default:
        return assertNever(read);
    }
  }
}

async function step(
  deps: ReplacementDeps,
  input: ReplacementInput,
  names: ReturnType<typeof workspaceNames>,
  control: CancelControl,
  command: string[],
  isDone: (states: GateStates) => boolean,
): Promise<Outcome<true, ReplacementReason>> {
  const changed = await deps.engine.change(command);
  switch (changed.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(changed.reason as ReplacementReason, changed.message, changed.externalText);
    case "unknown": {
      const read = await readTwoGatesWithRetry(deps, names, input.network, control);
      switch (read.kind) {
        case "failure":
        case "unknown":
          return read;
        case "success":
          if (isDone(read.value)) {
            return success(true);
          }
          return failure("refused", `the engine did not do ${command.join(" ")}`);
        default:
          return assertNever(read);
      }
    }
    default:
      return assertNever(changed);
  }
}

async function checkBeforeRemove(
  deps: ReplacementDeps,
  input: ReplacementInput,
  names: ReturnType<typeof workspaceNames>,
  control: CancelControl,
  staying: "old" | "new",
  going: "old" | "new",
): Promise<Outcome<true, ReplacementReason>> {
  const read = await readTwoGatesWithRetry(deps, names, input.network, control);
  switch (read.kind) {
    case "failure":
    case "unknown":
      return read;
    case "success": {
      const stayingState = staying === "old" ? read.value.oldGate : read.value.newGate;
      const goingState = going === "old" ? read.value.oldGate : read.value.newGate;
      const goingName = going === "old" ? names.gate : names.newGate;
      const address = addressAt(input.subnet, GATE_OFFSET);
      if (stayingState === undefined || !stayingState.running || stayingState.address !== address) {
        return failure("no_gate", NO_GATE_MESSAGE);
      }
      if (
        goingState === undefined ||
        goingState.labels["manamurl.workspace"] !== input.workspaceId
      ) {
        return failure(
          "name_in_use",
          `${goingName}: a container with this name belongs to a different workspace`,
        );
      }
      return success(true);
    }
    default:
      return assertNever(read);
  }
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

async function switchGatesWith(
  deps: ReplacementDeps,
  input: ReplacementInput,
  control?: CancelControl,
): Promise<Outcome<true, ReplacementReason>> {
  const initial = cancelledResult(control);
  if (initial !== undefined) {
    return initial;
  }
  const stepControl = control ?? makeCancelControl(deps.clock.now() + REPLACEMENT_LIMIT_MS);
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

  const disconnectOld = await step(
    deps,
    input,
    names,
    stepControl,
    ["network", "disconnect", input.network, names.gate],
    (states) => states.oldGate === undefined || states.oldGate.address === undefined,
  );
  switch (disconnectOld.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return disconnectOld;
    default:
      return assertNever(disconnectOld);
  }

  const disconnectNew = await step(
    deps,
    input,
    names,
    stepControl,
    ["network", "disconnect", input.network, names.newGate],
    (states) => states.newGate === undefined || states.newGate.address === undefined,
  );
  switch (disconnectNew.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return disconnectNew;
    default:
      return assertNever(disconnectNew);
  }

  const connectNew = await step(
    deps,
    input,
    names,
    stepControl,
    ["network", "connect", "--ip", address, input.network, names.newGate],
    (states) => states.newGate !== undefined && states.newGate.address === address,
  );
  switch (connectNew.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return connectNew;
    default:
      return assertNever(connectNew);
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

  const stopped = await step(
    deps,
    input,
    names,
    stepControl,
    ["stop", "--time", "2", names.gate],
    (states) => states.oldGate === undefined || !states.oldGate.running,
  );
  switch (stopped.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return stopped;
    default:
      return assertNever(stopped);
  }
  const guarded = await checkBeforeRemove(deps, input, names, stepControl, "new", "old");
  switch (guarded.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return guarded;
    default:
      return assertNever(guarded);
  }
  const removed = await step(
    deps,
    input,
    names,
    stepControl,
    ["rm", names.gate],
    (states) => states.oldGate === undefined,
  );
  switch (removed.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return removed;
    default:
      return assertNever(removed);
  }

  const renamed = await step(
    deps,
    input,
    names,
    stepControl,
    ["rename", names.newGate, names.gate],
    (states) =>
      states.newGate === undefined &&
      states.oldGate !== undefined &&
      states.oldGate.address === address,
  );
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

function asRollBackResult(
  result: Outcome<true, ReplacementReason>,
): Outcome<true, "no_gate" | "name_in_use"> {
  switch (result.kind) {
    case "success":
      return success(true);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    case "failure":
      if (result.reason === "name_in_use") {
        return failure("name_in_use", result.message, result.externalText);
      }
      return failure("no_gate", NO_GATE_MESSAGE);
    default:
      return assertNever(result);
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

async function rollBackWith(
  deps: ReplacementDeps,
  input: ReplacementInput,
  control: CancelControl,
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
    const disconnected = await step(
      deps,
      input,
      names,
      control,
      ["network", "disconnect", input.network, names.newGate],
      (states) => states.newGate === undefined || states.newGate.address === undefined,
    );
    if (disconnected.kind !== "success") {
      return asRollBackResult(disconnected);
    }
  }

  if (oldState.address !== address) {
    const connected = await step(
      deps,
      input,
      names,
      control,
      ["network", "connect", "--ip", address, input.network, names.gate],
      (states) => states.oldGate !== undefined && states.oldGate.address === address,
    );
    if (connected.kind !== "success") {
      return asRollBackResult(connected);
    }
  }

  if (!oldState.running) {
    const started = await step(
      deps,
      input,
      names,
      control,
      ["start", names.gate],
      (states) => states.oldGate !== undefined && states.oldGate.running,
    );
    if (started.kind !== "success") {
      return asRollBackResult(started);
    }
  }

  const probed = await probeOldGate(deps, names.gate, input.network, address);
  if (probed.kind !== "success") {
    return probed;
  }

  if (newState === undefined) {
    return success(true);
  }

  const stopped = await step(
    deps,
    input,
    names,
    control,
    ["stop", "--time", "2", names.newGate],
    (states) => states.newGate === undefined || !states.newGate.running,
  );
  if (stopped.kind !== "success") {
    return asRollBackResult(stopped);
  }
  const guarded = await checkBeforeRemove(deps, input, names, control, "old", "new");
  if (guarded.kind !== "success") {
    return asRollBackResult(guarded);
  }
  const removed = await step(
    deps,
    input,
    names,
    control,
    ["rm", names.newGate],
    (states) => states.newGate === undefined,
  );
  if (removed.kind !== "success") {
    return asRollBackResult(removed);
  }
  return success(true);
}

export async function rollBack(
  deps: ReplacementDeps,
  input: ReplacementInput,
): Promise<Outcome<true, "no_gate" | "name_in_use">> {
  const control = makeCancelControl(deps.clock.now() + REPLACEMENT_LIMIT_MS);
  return await rollBackWith(deps, input, control);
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
  const control = makeCancelControl(deps.clock.now() + REPLACEMENT_LIMIT_MS);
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
    if (!control.unknownReadPending && resolveTimeout !== undefined) {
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
