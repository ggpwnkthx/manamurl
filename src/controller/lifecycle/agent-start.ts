import { assertNever, Bug } from "../../shared/bug";
import { terminalDetailsSchema, termStateAnswerSchema } from "../../shared/link/schemas";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { newOperationId } from "../../shared/records/identifiers";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { requestChange, requestRead, type WorkspaceLink } from "../transport/workspace-link";
import { type AgentStartDecision, decideAgentStart, LOST_CONVERSATION_TEXT } from "./lost-answer";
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

const NO_CONVERSATION_LIMIT_MS = 10000;

type TerminalStateRead = { kind: "ended"; exitCode: number } | { kind: "wait" };

async function readTerminalState(
  context: StartContext,
  link: WorkspaceLink,
): Promise<TerminalStateRead> {
  const read = await requestRead(link, "term.state", { terminal: AGENT_TERMINAL }, 1);
  switch (read.kind) {
    case "success": {
      const parsed = termStateAnswerSchema.safeParse(read.value);
      if (!parsed.success) {
        return { kind: "wait" };
      }
      if (parsed.data.state !== "ended" || parsed.data.exitCode === null) {
        return { kind: "wait" };
      }
      return { kind: "ended", exitCode: parsed.data.exitCode };
    }
    case "failure":
      return { kind: "wait" };
    case "unknown":
      return { kind: "wait" };
    default:
      return assertNever(read);
  }
}

function waitTick(context: StartContext): Promise<void> {
  return new Promise<void>((resolve) => {
    context.deps.clock.after(500, resolve);
  });
}

async function waitForAgentEnd(
  context: StartContext,
  link: WorkspaceLink,
): Promise<"limit" | "zero" | number> {
  const deadline = context.deps.clock.now() + NO_CONVERSATION_LIMIT_MS;
  for (;;) {
    const state = await readTerminalState(context, link);
    if (state.kind === "ended") {
      return state.exitCode === 0 ? "zero" : state.exitCode;
    }
    if (context.deps.clock.now() >= deadline) {
      return "limit";
    }
    await waitTick(context);
    if (context.deps.clock.now() >= deadline) {
      return "limit";
    }
  }
}

async function logAgentStartDecision(
  context: StartContext,
  decision: AgentStartDecision,
): Promise<void> {
  context.deps.logger.log({
    level: "info",
    event: "workspace.agent_start_decision",
    message: `The agent-start decision is ${decision}.`,
  });
}

async function closeAgentTerminal(context: StartContext): Promise<Outcome<true>> {
  const link = context.deps.links.get(context.workspaceId);
  if (!link.found) {
    return failure("absent", `There is no link for workspace ${context.workspaceId}.`);
  }
  const operation = newOperationId(context.deps.ids, context.deps.clock);
  const closed = await requestChange(
    link.item,
    "term.close",
    { terminal: AGENT_TERMINAL },
    operation,
  );
  switch (closed.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(closed.reason, closed.message, closed.externalText);
    case "unknown":
      return unknown(closed.cause, closed.message, closed.externalText);
    default:
      return assertNever(closed);
  }
}

async function runResumeAgentStep(
  context: StartContext,
  commands: AgentCommands,
  decision: "resume_then_first" | "resume_then_lost_text",
  taskPrompt: string,
): Promise<Outcome<true>> {
  const resumed = await openAgentTerminal(context, commands, commands.resume());
  switch (resumed.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return resumed;
    default:
      return assertNever(resumed);
  }
  const link = context.deps.links.get(context.workspaceId);
  if (!link.found) {
    return failure("absent", `There is no link for workspace ${context.workspaceId}.`);
  }
  const firstEnd = await waitForAgentEnd(context, link.item);
  if (firstEnd === "zero" || firstEnd === "limit") {
    return success(true);
  }
  const closed = await closeAgentTerminal(context);
  switch (closed.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return closed;
    default:
      return assertNever(closed);
  }
  const text = decision === "resume_then_lost_text" ? LOST_CONVERSATION_TEXT : taskPrompt;
  const reopened = await openAgentTerminal(context, commands, commands.first(text));
  switch (reopened.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return reopened;
    default:
      return assertNever(reopened);
  }
  const secondEnd = await waitForAgentEnd(context, link.item);
  if (secondEnd === "zero" || secondEnd === "limit") {
    return success(true);
  }
  return failure("agent_ended", `The agent ended with the exit code ${secondEnd}.`);
}

export async function runAgentStep(
  context: StartContext,
  commands: AgentCommands,
): Promise<Outcome<true>> {
  const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${context.workspaceId}.`);
  }
  const record = stored.item;
  const lifecycle = record.lifecycle;
  if (lifecycle === undefined) {
    throw new Bug(`The workspace ${context.workspaceId} has no lifecycle data.`);
  }
  const instance = context.hello?.instance;
  if (instance === undefined) {
    throw new Bug(
      `The workspace ${context.workspaceId} has no supervisor instance before the agent starts.`,
    );
  }
  const decision = decideAgentStart({
    mark: record.agentStartMark,
    storedInstance: record.supervisorInstance,
    instance,
    agentTerminal: hasRunningAgentTerminal(context),
    promptTyped: lifecycle.promptTyped,
  });
  await logAgentStartDecision(context, decision);
  switch (decision) {
    case "already_started":
      return await storeStartMark(context, "started");
    case "first":
      return await openAgentTerminal(context, commands, commands.first(lifecycle.taskPrompt));
    case "resume_then_first":
    case "resume_then_lost_text":
      return await runResumeAgentStep(context, commands, decision, lifecycle.taskPrompt);
    default:
      return assertNever(decision);
  }
}
