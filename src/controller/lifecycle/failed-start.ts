import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import type { HostEngine } from "../containers/host-engine";
import type { LifecycleDeps, StartStep } from "./start";
import { stopContainers } from "./stop-containers";
import { changeState, type StateChange, type TransitionId } from "./transitions";

export type FailedStep = {
  step: StartStep["name"];
  since: number;
  result: Outcome<never>;
};

async function doTransition(
  deps: LifecycleDeps,
  workspaceId: string,
  transition: TransitionId,
  more?: StateChange,
): Promise<Outcome<true, string>> {
  const changed = await changeState(deps, workspaceId, transition, more);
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

function hostEngine(deps: LifecycleDeps, workspaceId: string): Outcome<HostEngine, string> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${workspaceId}.`);
  }
  const host = deps.hostOf(stored.item.hostId);
  switch (host.kind) {
    case "success":
      return success(host.value.engine);
    case "failure":
      return failure(host.reason, host.message, host.externalText);
    case "unknown":
      return unknown(host.cause, host.message, host.externalText);
    default:
      return assertNever(host);
  }
}

export async function endFailedStart(
  deps: LifecycleDeps,
  workspaceId: string,
  failed: FailedStep,
): Promise<Outcome<true, string>> {
  void failed;
  const marked = await doTransition(deps, workspaceId, "T5", {
    lifecycle: { stopCause: "failed_start" },
  });
  if (marked.kind !== "success") {
    return marked;
  }
  deps.links.close(workspaceId);
  const engine = hostEngine(deps, workspaceId);
  switch (engine.kind) {
    case "failure":
      return failure(engine.reason, engine.message, engine.externalText);
    case "unknown":
      return unknown(engine.cause, engine.message, engine.externalText);
    case "success":
      break;
    default:
      return assertNever(engine);
  }
  const stopped = await stopContainers(engine.value, workspaceId);
  switch (stopped.kind) {
    case "failure":
      return failure(stopped.reason, stopped.message, stopped.externalText);
    case "unknown":
      return unknown(stopped.cause, stopped.message, stopped.externalText);
    case "success":
      break;
    default:
      return assertNever(stopped);
  }
  return await doTransition(deps, workspaceId, "T10");
}

export async function continueStopping(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<{ state: "stopped" | "error" }, string>> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${workspaceId}.`);
  }
  const engine = hostEngine(deps, workspaceId);
  switch (engine.kind) {
    case "failure":
      return failure(engine.reason, engine.message, engine.externalText);
    case "unknown":
      return unknown(engine.cause, engine.message, engine.externalText);
    case "success":
      break;
    default:
      return assertNever(engine);
  }
  const stopped = await stopContainers(engine.value, workspaceId);
  switch (stopped.kind) {
    case "failure":
      return failure(stopped.reason, stopped.message, stopped.externalText);
    case "unknown":
      return unknown(stopped.cause, stopped.message, stopped.externalText);
    case "success":
      break;
    default:
      return assertNever(stopped);
  }
  const cause = stored.item.lifecycle?.stopCause;
  switch (cause) {
    case "failed_start": {
      const changed = await doTransition(deps, workspaceId, "T10");
      if (changed.kind !== "success") {
        return changed;
      }
      return success({ state: "error" });
    }
    case "stop_command":
    case "removal_command": {
      const changed = await doTransition(deps, workspaceId, "T9");
      if (changed.kind !== "success") {
        return changed;
      }
      return success({ state: "stopped" });
    }
    case undefined:
      return failure("not_permitted", `The workspace ${workspaceId} has no stop cause.`);
    default:
      return assertNever(cause);
  }
}
