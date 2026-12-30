import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import type { LifecycleDeps } from "./start";
import { stopContainers } from "./stop-containers";
import { changeState, updateWorkspace } from "./transitions";

export async function archiveWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<{ archived: true; stopped: Outcome<true> }, string>> {
  return await deps.locks.run(workspaceId, "archive", async () => {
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

    const changing = await changeState(deps, workspaceId, "T7", {
      lifecycle: { stopCause: "stop_command" },
    });
    switch (changing.kind) {
      case "success":
        break;
      case "failure":
        return failure(changing.reason, changing.message, changing.externalText);
      case "unknown":
        return unknown(changing.cause, changing.message, changing.externalText);
      default:
        return assertNever(changing);
    }

    deps.links.close(workspaceId);
    const stoppedResult = await stopContainers(hostResult.value.engine, workspaceId);
    switch (stoppedResult.kind) {
      case "success":
        break;
      case "failure":
        return success({
          archived: true,
          stopped: failure(stoppedResult.reason, stoppedResult.message, stoppedResult.externalText),
        });
      case "unknown":
        return success({
          archived: true,
          stopped: unknown(stoppedResult.cause, stoppedResult.message, stoppedResult.externalText),
        });
      default:
        return assertNever(stoppedResult);
    }

    const stopped = await changeState(deps, workspaceId, "T9");
    switch (stopped.kind) {
      case "success":
        return success({ archived: true, stopped: success(true) });
      case "failure":
        return failure(stopped.reason, stopped.message, stopped.externalText);
      case "unknown":
        return unknown(stopped.cause, stopped.message, stopped.externalText);
      default:
        return assertNever(stopped);
    }
  });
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
