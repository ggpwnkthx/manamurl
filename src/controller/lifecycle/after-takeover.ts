import { assertNever, Bug } from "../../shared/bug";
import { type HelloAnswer, terminalDetailsSchema } from "../../shared/link/schemas";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { isWorkspaceName } from "../data-model/label-data";
import { AGENT_TERMINAL } from "./read-before-start";
import type { LifecycleDeps } from "./start";
import { updateWorkspace } from "./transitions";

function hasRunningAgentTerminal(hello: HelloAnswer): boolean {
  const terminals = hello.terminals;
  if (!Array.isArray(terminals)) {
    return false;
  }
  for (const entry of terminals) {
    const parsed = terminalDetailsSchema.safeParse(entry);
    if (
      parsed.success &&
      parsed.data.terminal === AGENT_TERMINAL &&
      parsed.data.state === "running"
    ) {
      return true;
    }
  }
  return false;
}

export async function firstContact(
  deps: LifecycleDeps,
  workspaceId: string,
  hello: HelloAnswer,
  name?: string,
): Promise<Outcome<{ agent: "running" | "none" }, string>> {
  const agentRunning = hasRunningAgentTerminal(hello);
  const result = await updateWorkspace(deps.store, workspaceId, (old) => {
    const lifecycle = old.lifecycle;
    if (lifecycle === undefined) {
      throw new Bug(`The workspace ${workspaceId} has no lifecycle data.`);
    }
    const nameTaken =
      name !== undefined &&
      deps.store
        .list(workspaceKind)
        .some((stored) => stored.value.id !== workspaceId && stored.value.name === name);
    const useName = name !== undefined && isWorkspaceName(name) && !nameTaken;
    const next: WorkspaceRecord = {
      ...old,
      lifecycle: { ...lifecycle, adopted: false },
      ...(agentRunning
        ? { supervisorInstance: hello.instance, agentStartMark: "started" as const }
        : {}),
      ...(useName && name !== undefined ? { name } : {}),
    };
    return next;
  });
  switch (result.kind) {
    case "success":
      return success({ agent: agentRunning ? "running" : "none" });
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
