import { assertNever } from "../../shared/bug";
import type { Outcome } from "../../shared/outcome";
import { hostKind } from "../../shared/records/hosts";
import { newOperationId } from "../../shared/records/identifiers";
import type { LifecycleDeps } from "../lifecycle/start";
import type { WorkspaceView } from "../lifecycle/workspace-view";
import { planTakeover, type TakeoverCommand, type TakeoverPlan, takeOver } from "./takeover";

type TakeoverNotKnown = { workspaceId?: string; hostId: string; cause: string };

function causeText(message: string, fallback: string): string {
  return message.length > 0 ? message : fallback;
}

function hostProblem(deps: LifecycleDeps, hostId: string): string | null {
  const result = deps.hostOf(hostId);
  switch (result.kind) {
    case "failure":
      return causeText(result.message, result.reason);
    case "unknown":
      return causeText(result.message, result.cause);
    case "success": {
      const status = result.value.status();
      if (status.state === "online") {
        return null;
      }
      const fallback = `The host ${hostId} is not online.`;
      if (status.cause !== undefined && status.cause.length > 0) {
        return status.cause;
      }
      return status.hint !== undefined && status.hint.length > 0 ? status.hint : fallback;
    }
    default:
      return assertNever(result);
  }
}

export async function planTakeoverAll(
  deps: LifecycleDeps,
  views: readonly WorkspaceView[],
  controllerId: string,
): Promise<{ plans: TakeoverPlan[]; notKnown: TakeoverNotKnown[] }> {
  const plans: TakeoverPlan[] = [];
  const notKnown: TakeoverNotKnown[] = [];

  for (const stored of deps.store.list(hostKind)) {
    const cause = hostProblem(deps, stored.value.id);
    if (cause !== null) {
      notKnown.push({ hostId: stored.value.id, cause });
    }
  }

  for (const view of views) {
    if (view.owner.kind === "unknown") {
      notKnown.push({
        workspaceId: view.workspaceId,
        hostId: view.hostId,
        cause: causeText(view.owner.message, view.owner.cause),
      });
      continue;
    }
    if (!view.shown.adopted) {
      continue;
    }
    if (view.owner.kind !== "success" || view.owner.value === null) {
      continue;
    }
    if (view.owner.value.controllerId !== controllerId) {
      continue;
    }
    const plan = await planTakeover(deps, view.workspaceId);
    switch (plan.kind) {
      case "success":
        plans.push(plan.value);
        break;
      case "failure":
        notKnown.push({
          workspaceId: view.workspaceId,
          hostId: view.hostId,
          cause: causeText(plan.message, plan.reason),
        });
        break;
      case "unknown":
        notKnown.push({
          workspaceId: view.workspaceId,
          hostId: view.hostId,
          cause: causeText(plan.message, plan.cause),
        });
        break;
      default:
        return assertNever(plan);
    }
  }

  return { plans, notKnown };
}

export async function takeOverAll(
  deps: LifecycleDeps,
  plans: readonly TakeoverPlan[],
): Promise<{ workspaceId: string; result: Outcome<{ earlierOwner: string | null }, string> }[]> {
  const commands: TakeoverCommand[] = plans.map((plan) => ({
    operationId: newOperationId(deps.ids, deps.clock),
    workspaceId: plan.workspaceId,
    by: "person",
    expected: plan.expected,
  }));
  const results: {
    workspaceId: string;
    result: Outcome<{ earlierOwner: string | null }, string>;
  }[] = new Array(plans.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= commands.length) {
        return;
      }
      const plan = plans[index];
      const command = commands[index];
      if (plan === undefined || command === undefined) {
        return;
      }
      const result = await takeOver(deps, command);
      results[index] = { workspaceId: plan.workspaceId, result };
    }
  };
  const workers: Promise<void>[] = [];
  const count = Math.min(4, plans.length);
  for (let index = 0; index < count; index++) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return results;
}
