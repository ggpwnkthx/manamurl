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

function abortReason(signal: AbortSignal): string {
  const reason: unknown = signal.reason;
  if (typeof reason === "string") {
    return reason;
  }
  if (reason instanceof Error) {
    return reason.message;
  }
  return reason === undefined ? "interrupted" : String(reason);
}

function interrupted(signal: AbortSignal): Outcome<never> | undefined {
  if (!signal.aborted) {
    return undefined;
  }
  return unknown("interrupted", abortReason(signal));
}

async function storeStartMark(
  context: StartContext,
  mark: "asked" | "started",
  more?: { instance: string; operation: string },
): Promise<Outcome<true>> {
  const stop = interrupted(context.signal);
  if (stop !== undefined) {
    return stop;
  }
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
  const initialStop = interrupted(context.signal);
  if (initialStop !== undefined) {
    return initialStop;
  }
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
  const stopBeforeOpen = interrupted(context.signal);
  if (stopBeforeOpen !== undefined) {
    return stopBeforeOpen;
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
  const stopAfterOpen = interrupted(context.signal);
  if (stopAfterOpen !== undefined) {
    return stopAfterOpen;
  }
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

type TerminalStateRead =
  { kind: "ended"; exitCode: number } | { kind: "wait" } | { kind: "interrupted"; reason: string };

async function readTerminalState(
  context: StartContext,
  link: WorkspaceLink,
): Promise<TerminalStateRead> {
  const stopBeforeRead = interrupted(context.signal);
  if (stopBeforeRead !== undefined) {
    return { kind: "interrupted", reason: abortReason(context.signal) };
  }
  const read = await requestRead(link, "term.state", { terminal: AGENT_TERMINAL }, 1);
  const stopAfterRead = interrupted(context.signal);
  if (stopAfterRead !== undefined) {
    return { kind: "interrupted", reason: abortReason(context.signal) };
  }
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

function waitTick(context: StartContext): Promise<boolean> {
  const signal = context.signal;
  if (signal.aborted) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    let finished = false;
    let cancel: () => void = () => {};
    const finish = (completed: boolean): void => {
      if (finished) {
        return;
      }
      finished = true;
      cancel();
      signal.removeEventListener("abort", onAbort);
      resolve(completed);
    };
    const onAbort = (): void => {
      finish(false);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    cancel = context.deps.clock.after(500, () => {
      finish(true);
    });
    if (signal.aborted) {
      finish(false);
    }
  });
}

async function waitForAgentEnd(
  context: StartContext,
  link: WorkspaceLink,
): Promise<Outcome<"limit" | "zero" | number>> {
  const deadline = context.deps.clock.now() + NO_CONVERSATION_LIMIT_MS;
  for (;;) {
    const state = await readTerminalState(context, link);
    switch (state.kind) {
      case "interrupted":
        return unknown("interrupted", state.reason);
      case "ended":
        return success(state.exitCode === 0 ? "zero" : state.exitCode);
      case "wait":
        break;
      default:
        return assertNever(state);
    }
    if (context.deps.clock.now() >= deadline) {
      return success("limit");
    }
    const waited = await waitTick(context);
    if (!waited) {
      return unknown("interrupted", abortReason(context.signal));
    }
    if (context.deps.clock.now() >= deadline) {
      return success("limit");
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
  const stopBeforeClose = interrupted(context.signal);
  if (stopBeforeClose !== undefined) {
    return stopBeforeClose;
  }
  const operation = newOperationId(context.deps.ids, context.deps.clock);
  const closed = await requestChange(
    link.item,
    "term.close",
    { terminal: AGENT_TERMINAL },
    operation,
  );
  const stopAfterClose = interrupted(context.signal);
  if (stopAfterClose !== undefined) {
    return stopAfterClose;
  }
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
  const firstWait = await waitForAgentEnd(context, link.item);
  switch (firstWait.kind) {
    case "success":
      break;
    case "failure":
      return failure(firstWait.reason, firstWait.message, firstWait.externalText);
    case "unknown":
      return unknown(firstWait.cause, firstWait.message, firstWait.externalText);
    default:
      return assertNever(firstWait);
  }
  const firstEnd = firstWait.value;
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
  const secondWait = await waitForAgentEnd(context, link.item);
  switch (secondWait.kind) {
    case "success":
      break;
    case "failure":
      return failure(secondWait.reason, secondWait.message, secondWait.externalText);
    case "unknown":
      return unknown(secondWait.cause, secondWait.message, secondWait.externalText);
    default:
      return assertNever(secondWait);
  }
  const secondEnd = secondWait.value;
  if (secondEnd === "zero" || secondEnd === "limit") {
    return success(true);
  }
  return failure("agent_ended", `The agent ended with the exit code ${secondEnd}.`);
}

export async function runAgentStep(
  context: StartContext,
  commands: AgentCommands,
): Promise<Outcome<true>> {
  const initialStop = interrupted(context.signal);
  if (initialStop !== undefined) {
    return initialStop;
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
