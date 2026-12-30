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

export type ReplacementReason =
  GateReason | "audit_failed" | "no_answer" | "time_limit" | "no_gate";

export type ReplacementDeps = { engine: HostEngine; audit: Audit; clock: Clock };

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

function wait(clock: Clock, ms: number): Promise<void> {
  return new Promise((resolve) => {
    clock.after(ms, () => resolve());
  });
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

export async function prepareNewGate(
  deps: ReplacementDeps,
  input: ReplacementInput,
): Promise<Outcome<true, ReplacementReason>> {
  const names = workspaceNames(input.workspaceId);

  const inspected = await deps.engine.inspect("container", names.newGate);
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
    const probed = await probeGate(deps.engine, names.newGate, input.network, address);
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
    await wait(deps.clock, PROBE_INTERVAL_MS);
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

export async function switchGates(
  deps: ReplacementDeps,
  input: ReplacementInput,
): Promise<Outcome<true, ReplacementReason>> {
  const names = workspaceNames(input.workspaceId);
  const address = addressAt(input.subnet, GATE_OFFSET);

  const oldLabel = await readGateLabel(deps, names.gate, input.network);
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
    const probed = await probeGate(deps.engine, names.newGate, input.network, address);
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
        await wait(deps.clock, PROBE_INTERVAL_MS);
        break;
      }
      default:
        return assertNever(probed);
    }
  }

  const stopped = await requireChange(deps, ["stop", "--time", "2", names.gate]);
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
