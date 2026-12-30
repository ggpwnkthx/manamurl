import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { closeLink } from "./close-link";
import { runControlled } from "./control";
import { continueStopping } from "./failed-start";
import { endStart, type LifecycleDeps } from "./start";
import { stopContainers } from "./stop-containers";
import { ADOPTED_MESSAGE, changeState } from "./transitions";

export async function stopWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<{ state: "stopped" }, string>> {
  const beforeLock = deps.store.get(workspaceKind, [workspaceId]);
  if (beforeLock.found && beforeLock.item.state === "creating") {
    await endStart(deps, workspaceId, "stop_command");
  }
  return await runControlled(deps, workspaceId, "stop", async () => {
    const stored = deps.store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      return failure("not_permitted", `There is no workspace ${workspaceId}.`);
    }
    const record = stored.item;
    if (record.lifecycle?.adopted === true) {
      return failure("adopted", ADOPTED_MESSAGE);
    }
    switch (record.state) {
      case "stopped":
        return success({ state: "stopped" });
      case "error":
      case "removing":
        return failure(
          "not_permitted",
          `A workspace in the state ${record.state} cannot be stopped.`,
        );
      case "stopping": {
        const continued = await continueStopping(deps, workspaceId);
        switch (continued.kind) {
          case "success":
            if (continued.value.state === "stopped") {
              return success({ state: "stopped" });
            }
            return failure("not_permitted", "A workspace in the state error cannot be stopped.");
          case "failure":
            return failure(continued.reason, continued.message, continued.externalText);
          case "unknown":
            return unknown(continued.cause, continued.message, continued.externalText);
          default:
            return assertNever(continued);
        }
      }
      case "running": {
        const changed = await changeState(deps, workspaceId, "T7", {
          lifecycle: { stopCause: "stop_command" },
        });
        switch (changed.kind) {
          case "success":
            break;
          case "failure":
            return failure(changed.reason, changed.message, changed.externalText);
          case "unknown":
            return unknown(changed.cause, changed.message, changed.externalText);
          default:
            return assertNever(changed);
        }
        await closeLink(deps, workspaceId);

        const hostResult = deps.hostOf(record.hostId);
        switch (hostResult.kind) {
          case "failure":
            return failure(hostResult.reason, hostResult.message, hostResult.externalText);
          case "unknown":
            return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
          case "success":
            break;
          default:
            return assertNever(hostResult);
        }

        const stopped = await stopContainers(hostResult.value.engine, workspaceId);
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

        const finished = await changeState(deps, workspaceId, "T9");
        switch (finished.kind) {
          case "success":
            return success({ state: "stopped" });
          case "failure":
            return failure(finished.reason, finished.message, finished.externalText);
          case "unknown":
            return unknown(finished.cause, finished.message, finished.externalText);
          default:
            return assertNever(finished);
        }
      }
      case "creating": {
        const changed = await changeState(deps, workspaceId, "T5", {
          lifecycle: { stopCause: "stop_command" },
        });
        switch (changed.kind) {
          case "success":
            break;
          case "failure":
            return failure(changed.reason, changed.message, changed.externalText);
          case "unknown":
            return unknown(changed.cause, changed.message, changed.externalText);
          default:
            return assertNever(changed);
        }
        await closeLink(deps, workspaceId);

        const hostResult = deps.hostOf(record.hostId);
        switch (hostResult.kind) {
          case "failure":
            return failure(hostResult.reason, hostResult.message, hostResult.externalText);
          case "unknown":
            return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
          case "success":
            break;
          default:
            return assertNever(hostResult);
        }

        const stopped = await stopContainers(hostResult.value.engine, workspaceId);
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

        const finished = await changeState(deps, workspaceId, "T9");
        switch (finished.kind) {
          case "success":
            return success({ state: "stopped" });
          case "failure":
            return failure(finished.reason, finished.message, finished.externalText);
          case "unknown":
            return unknown(finished.cause, finished.message, finished.externalText);
          default:
            return assertNever(finished);
        }
      }
      default:
        return assertNever(record.state);
    }
  });
}
