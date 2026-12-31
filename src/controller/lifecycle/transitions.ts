import { assertNever, Bug } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { type LifecycleData, lifecycleOf } from "../../shared/records/lifecycle-data";
import {
  type StoredWorkspaceState,
  type WorkspaceRecord,
  workspaceKind,
} from "../../shared/records/projects";
import { logEvents } from "../diagnostics/events";
import type { Store } from "../store/store";
import type { LifecycleDeps } from "./start";

export type TransitionId =
  | "T1"
  | "T2"
  | "T3"
  | "T4"
  | "T5"
  | "T6"
  | "T7"
  | "T8"
  | "T9"
  | "T10"
  | "T11"
  | "T12"
  | "T13"
  | "T14"
  | "T15"
  | "T16"
  | "T17"
  | "T18";

export type StateChange = {
  lifecycle?: Partial<LifecycleData>;
  explanation?: { text: string };
  networkFault?: null;
  supervisorInstance?: string;
};

type StateName = StoredWorkspaceState | "none";

type Transition = {
  readonly id: TransitionId;
  readonly from: readonly StateName[];
  readonly to: StateName;
};

const ALL_STATES: readonly StoredWorkspaceState[] = [
  "creating",
  "running",
  "stopping",
  "stopped",
  "error",
  "removing",
];

export const TRANSITIONS: readonly Transition[] = [
  { id: "T1", from: ["none"], to: "creating" },
  { id: "T2", from: ["none"], to: "running" },
  { id: "T3", from: ["none"], to: "stopped" },
  { id: "T4", from: ["creating"], to: "running" },
  { id: "T5", from: ["creating"], to: "stopping" },
  { id: "T6", from: ["running"], to: "creating" },
  { id: "T7", from: ["running"], to: "stopping" },
  { id: "T8", from: ["running"], to: "stopped" },
  { id: "T9", from: ["stopping"], to: "stopped" },
  { id: "T10", from: ["stopping"], to: "error" },
  { id: "T11", from: ["stopped"], to: "creating" },
  { id: "T12", from: ["error"], to: "creating" },
  { id: "T13", from: ["error"], to: "stopping" },
  {
    id: "T14",
    from: ["creating", "running", "stopping", "stopped", "error"],
    to: "removing",
  },
  { id: "T15", from: ["removing"], to: "error" },
  { id: "T16", from: ["removing"], to: "none" },
  { id: "T17", from: ["stopped"], to: "running" },
  { id: "T18", from: ALL_STATES, to: "none" },
];

const RECORD_TRANSITIONS: ReadonlySet<TransitionId> = new Set(["T1", "T2", "T3", "T16", "T18"]);

export const ADOPTED_MESSAGE =
  "A different controller can control this workspace. Take over the workspace first.";

export async function changeState(
  deps: LifecycleDeps,
  workspaceId: string,
  transitionId: TransitionId,
  more?: StateChange,
): Promise<Outcome<true, "adopted" | "not_permitted" | "not_saved">> {
  if (RECORD_TRANSITIONS.has(transitionId)) {
    throw new Bug(`${transitionId} makes or deletes a record outside changeState.`);
  }
  const transition = TRANSITIONS.find((entry) => entry.id === transitionId);
  if (transition === undefined) {
    throw new Bug(`there is no transition ${transitionId}`);
  }
  const to = transition.to;
  if (to === "none") {
    throw new Bug(`${transitionId} deletes a record outside changeState.`);
  }

  let fromState: StoredWorkspaceState | undefined;
  const result = await deps.store.transact<"adopted" | "not_permitted">((tx) => {
    const stored = tx.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      return failure("not_permitted", `${transitionId} is not permitted from none.`);
    }
    const current = stored.item;
    if (current.lifecycle?.adopted === true && transitionId !== "T8" && transitionId !== "T17") {
      return failure("adopted", ADOPTED_MESSAGE);
    }
    if (!transition.from.includes(current.state)) {
      return failure("not_permitted", `${transitionId} is not permitted from ${current.state}.`);
    }
    fromState = current.state;
    let nextLifecycle = current.lifecycle;
    if (more?.lifecycle !== undefined) {
      const existingLifecycle =
        current.lifecycle === undefined ? {} : { lifecycle: current.lifecycle };
      nextLifecycle = { ...lifecycleOf(existingLifecycle), ...more.lifecycle };
    }
    if (nextLifecycle !== undefined) {
      nextLifecycle = { ...nextLifecycle, stateAt: deps.clock.now() };
    }
    let next: WorkspaceRecord = {
      ...current,
      state: to,
      ...(nextLifecycle === undefined ? {} : { lifecycle: nextLifecycle }),
    };
    if (
      (transitionId === "T4" || transitionId === "T9") &&
      next.lifecycle !== undefined &&
      "mainEnd" in next.lifecycle
    ) {
      const withoutMainEnd: LifecycleData = { ...next.lifecycle };
      delete withoutMainEnd.mainEnd;
      next = { ...next, lifecycle: withoutMainEnd };
    }
    if (more?.explanation !== undefined) {
      next = { ...next, explanation: more.explanation.text };
    }
    if (more?.networkFault === null) {
      const cleared: WorkspaceRecord = { ...next };
      delete cleared.networkFault;
      next = cleared;
    }
    if (more?.supervisorInstance !== undefined) {
      next = { ...next, supervisorInstance: more.supervisorInstance };
    }
    tx.put(workspaceKind, next);
    return success(true);
  });

  switch (result.kind) {
    case "success": {
      if (fromState === undefined) {
        throw new Bug(`${transitionId} changed the state without an earlier state.`);
      }
      deps.logger.log(
        logEvents.workspaceState(workspaceId, fromState, to, more?.explanation?.text),
      );
      return success(true);
    }
    case "failure":
      if (result.reason === "adopted" || result.reason === "not_permitted") {
        return failure(result.reason, result.message, result.externalText);
      }
      return failure("not_saved", result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

export async function updateWorkspace(
  store: Store,
  workspaceId: string,
  change: (old: WorkspaceRecord) => Omit<WorkspaceRecord, "state">,
): Promise<Outcome<true, "absent" | "not_saved">> {
  const result = await store.transact<"absent">((tx) => {
    const stored = tx.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      return failure("absent", `There is no workspace ${workspaceId}.`);
    }
    const updated = change(stored.item);
    tx.put(workspaceKind, { ...updated, state: stored.item.state });
    return success(true);
  });
  switch (result.kind) {
    case "success":
      return success(true);
    case "failure":
      if (result.reason === "absent") {
        return failure("absent", result.message, result.externalText);
      }
      return failure("not_saved", result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}
