import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { makeError } from "../../shared/errors/error-message";
import type { HelloAnswer } from "../../shared/link/schemas";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { newOperationId } from "../../shared/records/identifiers";
import type { SetupMark } from "../../shared/records/lifecycle-data";
import { workspaceKind } from "../../shared/records/projects";
import { setupCommandStart, setupResultText } from "../../shared/setup-command";
import { newRequestId } from "../diagnostics/request-errors";
import { requestChange, requestRead } from "../transport/workspace-link";
import type { StartContext } from "./start";
import { updateWorkspace } from "./transitions";

export const SETUP_LIMIT_MS = 900000; // LFC section 4.5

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

function waitMs(clock: Clock, ms: number, signal: AbortSignal): Promise<boolean> {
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
    cancel = clock.after(ms, () => {
      finish(true);
    });
    if (signal.aborted) {
      finish(false);
    }
  });
}

function hasSetupTerminal(hello: HelloAnswer | undefined, terminal: string): boolean {
  const terminals = hello?.terminals;
  if (!Array.isArray(terminals)) {
    return false;
  }
  return terminals.some(
    (entry) =>
      typeof entry === "object" &&
      entry !== null &&
      "terminal" in entry &&
      entry.terminal === terminal,
  );
}

function endedExitCode(answer: unknown): number | undefined {
  if (typeof answer !== "object" || answer === null) {
    return undefined;
  }
  if (!("state" in answer) || !("exitCode" in answer)) {
    return undefined;
  }
  if (answer.state !== "ended" || typeof answer.exitCode !== "number") {
    return undefined;
  }
  return answer.exitCode;
}

async function saveSetup(
  context: StartContext,
  setup: SetupMark,
  notice?: string,
): Promise<Outcome<true, "absent" | "not_saved">> {
  return await updateWorkspace(context.deps.store, context.workspaceId, (old) => {
    const lifecycle = old.lifecycle;
    if (lifecycle === undefined) {
      throw new Bug(`The workspace ${context.workspaceId} has no lifecycle data.`);
    }
    return {
      ...old,
      lifecycle: {
        ...lifecycle,
        setup,
        ...(notice === undefined ? {} : { setupNotice: notice }),
      },
    };
  });
}

function propagateSave(result: Outcome<true, "absent" | "not_saved">): Outcome<true> | undefined {
  switch (result.kind) {
    case "success":
      return undefined;
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

export async function runSetupCommand(context: StartContext): Promise<Outcome<true>> {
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
  const project = context.deps.projects.get(record.projectId);
  if (!project.found) {
    return failure("project_absent", `There is no project ${record.projectId}.`);
  }
  const command = project.item.settings.setup;
  if (typeof command !== "string") {
    return success(true);
  }
  if (lifecycle.setup !== undefined && lifecycle.setup.state !== "started") {
    return success(true);
  }
  const wasStarted = lifecycle.setup?.state === "started";
  if (!wasStarted) {
    const stopBeforeSave = interrupted(context.signal);
    if (stopBeforeSave !== undefined) {
      return stopBeforeSave;
    }
    const saved = propagateSave(await saveSetup(context, { state: "started" }));
    if (saved !== undefined) {
      return saved;
    }
  }
  const link = context.deps.links.get(context.workspaceId);
  if (!link.found) {
    return failure("absent", `There is no link for workspace ${context.workspaceId}.`);
  }
  const start = setupCommandStart(command);
  const skipOpen = wasStarted && hasSetupTerminal(context.hello, start.terminal);
  if (!skipOpen) {
    const stopBeforeOpen = interrupted(context.signal);
    if (stopBeforeOpen !== undefined) {
      return stopBeforeOpen;
    }
    const operation = newOperationId(context.deps.ids, context.deps.clock);
    const opened = await requestChange(
      link.item,
      "term.open",
      {
        terminal: start.terminal,
        argv: start.argv,
        cwd: start.directory,
        env: {},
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
  }
  const startedAt = context.deps.clock.now();
  for (;;) {
    const stopBeforeRead = interrupted(context.signal);
    if (stopBeforeRead !== undefined) {
      return stopBeforeRead;
    }
    const read = await requestRead(link.item, "term.state", { terminal: start.terminal }, 1);
    const stopAfterRead = interrupted(context.signal);
    if (stopAfterRead !== undefined) {
      return stopAfterRead;
    }
    let exitCode: number | undefined;
    switch (read.kind) {
      case "success":
        exitCode = endedExitCode(read.value);
        break;
      case "failure":
      case "unknown":
        break;
      default:
        assertNever(read);
    }
    if (exitCode !== undefined) {
      const stopBeforeSave = interrupted(context.signal);
      if (stopBeforeSave !== undefined) {
        return stopBeforeSave;
      }
      const text = setupResultText(exitCode);
      const saved = propagateSave(
        await saveSetup(
          context,
          { state: "ended", exitCode },
          text.found ? text.item.agent : undefined,
        ),
      );
      if (saved !== undefined) {
        return saved;
      }
      if (text.found) {
        const stopBeforeRaise = interrupted(context.signal);
        if (stopBeforeRaise !== undefined) {
          return stopBeforeRaise;
        }
        context.deps.problems.raise(
          `setup:${context.workspaceId}`,
          makeError({
            code: "internal-error",
            outcome: "failure",
            what: "The setup command failed.",
            cause: { known: true, text: text.item.person },
            next: "Correct the setup command of the project.",
            request: newRequestId(context.deps.ids),
          }),
        );
      }
      return success(true);
    }
    if (context.deps.clock.now() - startedAt >= SETUP_LIMIT_MS) {
      const stopBeforeSave = interrupted(context.signal);
      if (stopBeforeSave !== undefined) {
        return stopBeforeSave;
      }
      const saved = propagateSave(await saveSetup(context, { state: "still_running" }));
      if (saved !== undefined) {
        return saved;
      }
      return success(true);
    }
    const waited = await waitMs(context.deps.clock, 1000, context.signal);
    if (!waited) {
      return unknown("interrupted", abortReason(context.signal));
    }
  }
}
