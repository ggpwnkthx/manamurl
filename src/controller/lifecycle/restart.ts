import { assertNever } from "../../shared/bug";
import { failure, type Outcome, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { closeLink } from "./close-link";
import { runControlled } from "./control";
import { endFailedStart } from "./failed-start";
import { readMain } from "./read-before-start";
import { type LifecycleDeps, runSteps, startWorkspace } from "./start";
import { stopContainers } from "./stop-containers";
import { changeState } from "./transitions";

export async function restartWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<{ state: "running" }, string>> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("not_permitted", `There is no workspace ${workspaceId}.`);
  }
  const record = stored.item;
  switch (record.state) {
    case "stopped":
    case "error":
      return await startWorkspace(deps, workspaceId, "restart_by_person");
    case "creating":
    case "stopping":
    case "removing":
      return failure(
        "not_permitted",
        `A workspace in the state ${record.state} cannot be restarted.`,
      );
    case "running":
      return await runControlled(deps, workspaceId, "start", async (signal) => {
        const currentStored = deps.store.get(workspaceKind, [workspaceId]);
        if (!currentStored.found) {
          return failure("not_permitted", `There is no workspace ${workspaceId}.`);
        }
        const current = currentStored.item;
        if (current.state !== "running") {
          return failure(
            "not_permitted",
            `A workspace in the state ${current.state} cannot be restarted.`,
          );
        }
        const hostResult = deps.hostOf(current.hostId);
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
        const host = hostResult.value;
        const read = await readMain(host.engine, workspaceId);
        switch (read.kind) {
          case "failure":
            return failure(read.reason, read.message, read.externalText);
          case "unknown":
            return unknown(read.cause, read.message, read.externalText);
          case "success":
            break;
          default:
            return assertNever(read);
        }
        const since = deps.clock.now();
        const changed = await changeState(deps, workspaceId, "T6");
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
        const stopped = await stopContainers(host.engine, workspaceId);
        switch (stopped.kind) {
          case "success":
            break;
          case "failure":
            await endFailedStart(deps, workspaceId, {
              step: "containers",
              since,
              result: stopped,
            });
            return failure(stopped.reason, stopped.message, stopped.externalText);
          case "unknown":
            await endFailedStart(deps, workspaceId, {
              step: "containers",
              since,
              result: stopped,
            });
            return unknown(stopped.cause, stopped.message, stopped.externalText);
          default:
            return assertNever(stopped);
        }
        return await runSteps(deps, workspaceId, {
          kind: "restart_by_person",
          before: { main: "stopped" },
          keep: false,
          signal,
        });
      });
    default:
      return assertNever(record.state);
  }
}
