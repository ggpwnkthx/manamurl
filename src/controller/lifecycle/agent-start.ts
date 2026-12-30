import { assertNever, Bug } from "../../shared/bug";
import { terminalDetailsSchema } from "../../shared/link/schemas";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { newOperationId } from "../../shared/records/identifiers";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { requestChange } from "../transport/workspace-link";
import { AGENT_TERMINAL } from "./read-before-start";
import type { LifecycleDeps, StartContext } from "./start";

export type AgentCommands = {
  first(text: string): string[];
  resume(): string[];
  env: Record<string, string>;
  promptRoute: "argument" | "terminal";
};

async function storeStartMark(
  context: StartContext,
  mark: "asked" | "started",
  more?: { instance: string; operation: string },
): Promise<Outcome<true>> {
  const result = await setAgentStartMark(context.deps, context.workspaceId, mark, more);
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

export async function setAgentStartMark(
  deps: LifecycleDeps,
  workspaceId: string,
  mark: "asked" | "started",
  more?: { instance: string; operation: string },
): Promise<Outcome<true, string>> {
  const result = await deps.store.transact<"absent">((tx) => {
    const stored = tx.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      return failure("absent", `There is no workspace ${workspaceId}.`);
    }
    const old = stored.item;
    if (mark === "asked" && old.agentStartMark === "started") {
      throw new Bug("The agent-start mark cannot go back to asked after started.");
    }
    let next: WorkspaceRecord = { ...old, agentStartMark: mark };
    if (more !== undefined) {
      const lifecycle = old.lifecycle;
      if (lifecycle === undefined) {
        throw new Bug(`The workspace ${workspaceId} has no lifecycle data.`);
      }
      next = {
        ...next,
        supervisorInstance: more.instance,
        lifecycle: { ...lifecycle, agentOp: more.operation },
      };
    }
    tx.put(workspaceKind, next);
    return success(true);
  });
  switch (result.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(
        result.reason === "absent" ? "absent" : "not_saved",
        result.message,
        result.externalText,
      );
    case "unknown":
      return failure("not_saved", result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

export async function openAgentTerminal(
  context: StartContext,
  commands: AgentCommands,
  argv: string[],
): Promise<Outcome<true>> {
  const instance = context.hello?.instance;
  if (instance === undefined) {
    throw new Bug(
      `The workspace ${context.workspaceId} has no supervisor instance before the agent starts.`,
    );
  }
  const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${context.workspaceId}.`);
  }
  const operation = newOperationId(context.deps.ids, context.deps.clock);
  const mark = stored.item.agentStartMark === "started" ? "started" : "asked";
  const marked = await storeStartMark(context, mark, { instance, operation });
  switch (marked.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return marked;
    default:
      return assertNever(marked);
  }
  const link = context.deps.links.get(context.workspaceId);
  if (!link.found) {
    return failure("absent", `There is no link for workspace ${context.workspaceId}.`);
  }
  const opened = await requestChange(
    link.item,
    "term.open",
    {
      terminal: AGENT_TERMINAL,
      argv,
      env: commands.env,
      cwd: "/workspace",
      cols: 80,
      rows: 24,
    },
    operation,
  );
  switch (opened.kind) {
    case "success":
      break;
    case "failure":
      return failure(opened.reason, opened.message, opened.externalText);
    case "unknown":
      return unknown(opened.cause, opened.message, opened.externalText);
    default:
      return assertNever(opened);
  }
  return await storeStartMark(context, "started");
}

function hasRunningAgentTerminal(context: StartContext): boolean {
  const terminals = context.hello?.terminals;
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

export async function runAgentStep(
  context: StartContext,
  commands: AgentCommands,
): Promise<Outcome<true>> {
  if (hasRunningAgentTerminal(context)) {
    return await storeStartMark(context, "started");
  }
  const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${context.workspaceId}.`);
  }
  const record = stored.item;
  const lifecycle = record.lifecycle;
  if (lifecycle === undefined) {
    throw new Bug(`The workspace ${context.workspaceId} has no lifecycle data.`);
  }
  const taskPrompt = lifecycle.taskPrompt;
  const argv = record.agentStartMark === "none" ? commands.first(taskPrompt) : commands.resume();
  return await openAgentTerminal(context, commands, argv);
}
