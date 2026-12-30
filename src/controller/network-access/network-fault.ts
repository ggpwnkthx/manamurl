import { assertNever } from "../../shared/bug";
import { systemClock } from "../../shared/clock";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { startContainer } from "../containers/create-container";
import type { HostEngine } from "../containers/host-engine";
import type { Store } from "../store/store";
import { createGate, type GateInput, type GateReason } from "./gate-container";
import { probeGate, readGateState } from "./probe-gate";

export type RouteState = { fault: false } | { fault: true; cause: string };

const READ_FAILURE_REASONS: readonly GateReason[] = [
  "refused",
  "absent",
  "name_in_use",
  "object_in_use",
];

function isReadFailureReason(reason: string): reason is GateReason {
  return READ_FAILURE_REASONS.some((entry) => entry === reason);
}

export async function checkRoute(
  engine: HostEngine,
  input: { gate: string; network: string; address: string },
): Promise<Outcome<RouteState, never>> {
  const read = await readGateState(engine, input.gate, input.network);
  switch (read.kind) {
    case "failure":
      return unknown("no_answer", read.message, read.externalText);
    case "unknown":
      return unknown(read.cause, read.message, read.externalText);
    case "success": {
      if (!read.value.found) {
        return success({ fault: true, cause: "the gate is absent" });
      }
      const state = read.value.item;
      if (!state.running) {
        return success({ fault: true, cause: "the gate does not run" });
      }
      if (state.address === undefined || state.address !== input.address) {
        return success({ fault: true, cause: "the gate does not have its address" });
      }
      break;
    }
    default:
      return assertNever(read);
  }
  const probed = await probeGate(engine, input.gate, input.network, input.address);
  switch (probed.kind) {
    case "success":
      return success({ fault: false });
    case "failure":
      return success({ fault: true, cause: "the proxy of the gate does not answer" });
    case "unknown":
      return unknown(probed.cause, probed.message, probed.externalText);
    default:
      return assertNever(probed);
  }
}

export async function updateNetworkFault(
  store: Store,
  workspaceId: string,
  route: Outcome<RouteState, never>,
): Promise<Outcome<true, string>> {
  const result = await store.transact<string>((tx) => {
    const existing = tx.get(workspaceKind, [workspaceId]);
    if (!existing.found) {
      return failure("absent", `there is no workspace ${workspaceId}`);
    }
    switch (route.kind) {
      case "success": {
        if (!route.value.fault) {
          const next = { ...existing.item };
          delete next.networkFault;
          tx.put(workspaceKind, next);
          return success(true);
        }
        const cause = route.value.cause;
        const earlier = existing.item.networkFault;
        const at =
          earlier !== undefined && earlier.cause === cause ? earlier.at : systemClock.now();
        tx.put(workspaceKind, { ...existing.item, networkFault: { cause, at } });
        return success(true);
      }
      case "unknown":
        return success(true);
      case "failure":
        return failure(route.reason, route.message, route.externalText);
      default:
        return assertNever(route);
    }
  });
  switch (result.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

export async function repairGate(
  engine: HostEngine,
  input: GateInput,
): Promise<Outcome<true, GateReason>> {
  const read = await readGateState(engine, input.name, input.network);
  switch (read.kind) {
    case "failure": {
      if (isReadFailureReason(read.reason)) {
        return failure(read.reason, read.message, read.externalText);
      }
      return failure("refused", read.message, read.externalText);
    }
    case "unknown":
      return unknown(read.cause, read.message, read.externalText);
    case "success": {
      if (!read.value.found) {
        return await createGate(engine, input);
      }
      const expectedOwner = input.labels["manamurl.workspace"];
      const owner = read.value.item.labels["manamurl.workspace"];
      if (expectedOwner === undefined || owner === undefined || owner !== expectedOwner) {
        return failure(
          "name_in_use",
          `${input.name}: a container with this name belongs to a different workspace`,
        );
      }
      if (!read.value.item.running) {
        return await startContainer(engine, input.name);
      }
      return success(true);
    }
    default:
      return assertNever(read);
  }
}
