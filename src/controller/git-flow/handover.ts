import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import type { ActionCaller } from "../caller";
import { controllerFiles } from "../data-model/controller-files";
import { workspaceNames } from "../data-model/object-names";
import type { LifecycleDeps } from "../lifecycle/start";
import { enginePush } from "./engine-push";
import type { GitRefusal } from "./run-git";
import { readRef, workspaceRef } from "./workspace-refs";

const NO_RELATION_MESSAGE = "This agent cannot hand over commits between these workspaces.";

function noRelation(): Outcome<never, "no_relation"> {
  return failure("no_relation", NO_RELATION_MESSAGE);
}

export function mayHandOver(
  actor: ActionCaller,
  sender: WorkspaceRecord & { id: string },
  receiver: WorkspaceRecord & { id: string },
  orchestratorId: string | undefined,
): Outcome<true, "no_relation"> {
  if (sender.projectId !== receiver.projectId) {
    return noRelation();
  }
  switch (actor.kind) {
    case "person":
      return success(true);
    case "agent": {
      const actorId = actor.workspaceId;
      if (actorId === orchestratorId) {
        return success(true);
      }
      const parentOfSender = actorId === sender.parentId;
      const receiverOrParent = actorId === receiver.id || actorId === receiver.parentId;
      if (parentOfSender && receiverOrParent) {
        return success(true);
      }
      return noRelation();
    }
    default:
      return assertNever(actor);
  }
}

function orchestratorIdOf(deps: LifecycleDeps, projectId: string): string | undefined {
  const orchestrators = deps.store
    .list(workspaceKind)
    .filter(
      (stored) => stored.value.projectId === projectId && stored.value.role === "orchestrator",
    );
  if (orchestrators.length !== 1) {
    return undefined;
  }
  return orchestrators[0]?.value.id;
}

export async function handOver(
  deps: LifecycleDeps,
  actor: ActionCaller,
  senderId: string,
  receiverId: string,
): Promise<
  Outcome<{ reference: string; commit: string }, "no_relation" | "no_commits" | GitRefusal>
> {
  const senderStored = deps.store.get(workspaceKind, [senderId]);
  const receiverStored = deps.store.get(workspaceKind, [receiverId]);
  if (!senderStored.found || !receiverStored.found) {
    return noRelation();
  }
  const sender = senderStored.item;
  const receiver = receiverStored.item;
  const orchestratorId = orchestratorIdOf(deps, sender.projectId);
  const allowed = mayHandOver(actor, sender, receiver, orchestratorId);
  switch (allowed.kind) {
    case "success":
      break;
    case "failure":
      return allowed;
    case "unknown":
      return allowed;
    default:
      return assertNever(allowed);
  }

  const mirror = controllerFiles(deps.dirs).mirror(sender.projectId);
  const head = await readRef(deps.clock, mirror, workspaceRef(senderId, "head"));
  let commit: string;
  switch (head.kind) {
    case "success": {
      if (!head.value.found) {
        return failure(
          "no_commits",
          `The controller has no commits of the workspace ${sender.name}.`,
        );
      }
      commit = head.value.item;
      break;
    }
    case "failure":
      return head;
    case "unknown":
      return head;
    default:
      return assertNever(head);
  }

  const hostResult = deps.hostOf(receiver.hostId);
  switch (hostResult.kind) {
    case "success":
      break;
    case "failure":
      return unknown("no_answer", hostResult.message);
    case "unknown":
      return hostResult;
    default:
      return assertNever(hostResult);
  }
  const host = hostResult.value;

  const reference = `refs/remotes/manamurl/${sender.name}`;
  const pushed = await enginePush(host.access, {
    mirror,
    container: workspaceNames(receiverId).main,
    directory: "/workspace",
    references: [`+${commit}:${reference}`],
    prune: false,
  });
  switch (pushed.kind) {
    case "success":
      return success({ reference, commit });
    case "failure":
      return failure(pushed.reason, pushed.message, pushed.externalText);
    case "unknown":
      return pushed;
    default:
      return assertNever(pushed);
  }
}
