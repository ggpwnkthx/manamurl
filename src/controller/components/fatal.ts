import { makeError } from "../../shared/errors/error-message";
import type { IdSource } from "../../shared/id-source";
import { logEvents } from "../diagnostics/events";
import type { Logger } from "../diagnostics/logger";
import type { Problems } from "../diagnostics/problems";
import { readLogEntries } from "../diagnostics/read-log";
import { newRequestId } from "../diagnostics/request-errors";

function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.stack === undefined) {
      return `${error.name}: ${error.message}`;
    }
    return `${error.message}\n${error.stack}`;
  }
  return String(error);
}

export function endAfterError(logger: Logger, error: unknown, exit: (code: number) => void): void {
  logger.log(logEvents.controllerFatal(describeError(error)));
  exit(1);
}

export function tellLastEnd(context: {
  stateDirectory: string;
  logger: Logger;
  problems: Problems;
  ids: IdSource;
}): void {
  const { entries } = readLogEntries(context.stateDirectory, {});
  let fatalIndex = -1;
  for (let index = 0; index < entries.length; index++) {
    if (entries[index]?.event === "controller.fatal") {
      fatalIndex = index;
    }
  }
  const fatalEntry = entries[fatalIndex];
  if (fatalEntry === undefined) {
    return;
  }
  for (let index = fatalIndex + 1; index < entries.length; index++) {
    if (entries[index]?.event === "controller.fatal_told") {
      return;
    }
  }
  const time = fatalEntry.time;
  context.problems.raise(
    "last-end",
    makeError({
      code: "internal-error",
      outcome: "failure",
      what: `The controller ended because of an error at ${time}.`,
      cause: { known: false },
      next: 'Run "manamurl logs" to see the entries.',
      request: newRequestId(context.ids),
    }),
  );
  context.logger.log(logEvents.controllerFatalTold(time));
}
