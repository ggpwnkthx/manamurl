import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import type { LifecycleDeps } from "./start";
import { stopWorkspace } from "./stop";
import { ADOPTED_MESSAGE, updateWorkspace } from "./transitions";

export async function archiveWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<{ archived: true; stopped: Outcome<true> }, string>> {
  const early = await deps.locks.run(
    workspaceId,
    "archive",
    async (): Promise<Outcome<{ archived: true; stopped: Outcome<true> }, string> | undefined> => {
      const current = deps.store.get(workspaceKind, [workspaceId]);
      if (current.found && current.item.lifecycle?.adopted === true) {
        return failure("adopted", ADOPTED_MESSAGE);
      }
      const marked = await updateWorkspace(deps.store, workspaceId, (old) => ({
        ...old,
        archived: true,
      }));
      switch (marked.kind) {
        case "success":
          break;
        case "failure":
          return failure(marked.reason, marked.message, marked.externalText);
        case "unknown":
          return unknown(marked.cause, marked.message, marked.externalText);
        default:
          return assertNever(marked);
      }

      const stored = deps.store.get(workspaceKind, [workspaceId]);
      if (!stored.found) {
        return failure("absent", `There is no workspace ${workspaceId}.`);
      }
      const record = stored.item;

      const hostResult = deps.hostOf(record.hostId);
      switch (hostResult.kind) {
        case "failure":
        case "unknown":
          return success({
            archived: true,
            stopped: unknown("no_answer", "The host does not answer."),
          });
        case "success":
          break;
        default:
          return assertNever(hostResult);
      }

      if (record.state !== "running") {
        return success({ archived: true, stopped: success(true) });
      }
      return undefined;
    },
  );
  if (early !== undefined) {
    return early;
  }

  const stopped = await stopWorkspace(deps, workspaceId);
  switch (stopped.kind) {
    case "success":
      return success({ archived: true, stopped: success(true) });
    case "failure":
      return success({
        archived: true,
        stopped: failure(stopped.reason, stopped.message, stopped.externalText),
      });
    case "unknown":
      return success({
        archived: true,
        stopped: unknown(stopped.cause, stopped.message, stopped.externalText),
      });
    default:
      return assertNever(stopped);
  }
}

export async function unarchiveWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<true, string>> {
  const updated = await updateWorkspace(deps.store, workspaceId, (old) => ({
    ...old,
    archived: false,
  }));
  switch (updated.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(updated.reason, updated.message, updated.externalText);
    case "unknown":
      return unknown(updated.cause, updated.message, updated.externalText);
    default:
      return assertNever(updated);
  }
}
