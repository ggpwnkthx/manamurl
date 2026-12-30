import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { GateRules } from "../../shared/gate-rules";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { HostEngine } from "../containers/host-engine";
import type { Audit } from "../containers/startup-sequence";
import { workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import { createGate, type GateReason, NEW_GATE_OFFSET } from "./gate-container";
import { probeGate } from "./probe-gate";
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
