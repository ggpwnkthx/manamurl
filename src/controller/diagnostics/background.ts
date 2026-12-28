import { assertNever } from "../../shared/bug";
import { makeError } from "../../shared/errors/error-message";
import type { IdSource } from "../../shared/id-source";
import type { Outcome } from "../../shared/outcome";
import { logEvents } from "./events";
import type { Logger } from "./logger";
import type { Problems } from "./problems";
import { newRequestId } from "./request-errors";

function throwCauseText(error: unknown): string {
  if (error instanceof Error) {
    if (error.stack === undefined) {
      return error.message;
    }
    return `${error.message}\n${error.stack}`;
  }
  return String(error);
}

function resultCauseText(message: string, externalText?: string): string {
  if (externalText === undefined) {
    return message;
  }
  return `${message}\n${externalText}`;
}

export async function runBackgroundTask(
  context: { logger: Logger; problems: Problems; ids: IdSource },
  name: string,
  task: () => Promise<Outcome<true>>,
): Promise<void> {
  const key = `task:${name}`;
  let result: Outcome<true>;
  try {
    result = await task();
  } catch (error) {
    const request = newRequestId(context.ids);
    const cause = throwCauseText(error);
    context.logger.log(logEvents.errorOutsideRequest(name, request, cause));
    if (!context.problems.present().some((problem) => problem.key === key)) {
      context.problems.raise(
        key,
        makeError({
          code: "internal-error",
          outcome: "failure",
          what: `The task "${name}" failed.`,
          cause: { known: false },
          next: `Run "manamurl logs" and examine the entry with the request ${request}.`,
          request,
        }),
      );
    }
    return;
  }

  switch (result.kind) {
    case "success":
      context.problems.end(key);
      return;
    case "failure":
    case "unknown": {
      const request = newRequestId(context.ids);
      const cause = resultCauseText(result.message, result.externalText);
      context.logger.log(logEvents.errorOutsideRequest(name, request, cause));
      context.problems.raise(
        key,
        makeError({
          code: "internal-error",
          outcome: result.kind === "failure" ? "failure" : "not known",
          what: `The task "${name}" failed.`,
          cause: { known: true, text: result.message },
          next: `Run "manamurl logs" and examine the entry with the request ${request}.`,
          request,
          ...(result.externalText === undefined ? {} : { external: result.externalText }),
        }),
      );
      return;
    }
    default:
      return assertNever(result);
  }
}
