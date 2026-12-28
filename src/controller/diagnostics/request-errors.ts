import { assertNever } from "../../shared/bug";
import { type ErrorBody, makeError } from "../../shared/errors/error-message";
import type { IdSource } from "../../shared/id-source";
import type { Outcome } from "../../shared/outcome";
import { type OutsideText, outsideText } from "../../shared/outside-text";
import { hostKind } from "../../shared/records/hosts";
import { projectKind, workspaceKind } from "../../shared/records/projects";
import type { Store } from "../store/store";
import type { Logger } from "./logger";

export function newRequestId(ids: IdSource): string {
  let text = "";
  for (const byte of ids.randomBytes(3)) {
    text += byte.toString(16).padStart(2, "0");
  }
  return text;
}

export function reportError(logger: Logger, body: ErrorBody): ErrorBody {
  const cause = body.external === undefined ? body.cause : `${body.cause}\n${body.external}`;
  logger.log({
    level: "error",
    event: "request.failed",
    message: body.what,
    request: body.request,
    code: body.code,
    cause,
  });
  return body;
}

function errorDetails(error: unknown): string {
  if (error instanceof Error) {
    if (error.stack === undefined) {
      return `${error.name}: ${error.message}`;
    }
    return `${error.message}\n${error.stack}`;
  }
  return String(error);
}

export function unexpectedError(
  logger: Logger,
  request: string,
  what: string,
  error: unknown,
): ErrorBody {
  logger.log({
    level: "error",
    event: "request.failed",
    message: what,
    request,
    code: "internal-error",
    cause: errorDetails(error),
  });
  return makeError({
    code: "internal-error",
    outcome: "failure",
    what,
    cause: { known: false },
    next: `Run "manamurl logs" and examine the entry with the request ${request}.`,
    request,
  });
}

export function nameOf(store: Store, kind: "workspace" | "host" | "project", id: string): string {
  switch (kind) {
    case "workspace": {
      const record = store.get(workspaceKind, [id]);
      return record.found ? `"${record.item.name}"` : `workspace ${id}`;
    }
    case "host": {
      const record = store.get(hostKind, [id]);
      return record.found ? `"${record.item.name}"` : `host ${id}`;
    }
    case "project": {
      const record = store.get(projectKind, [id]);
      return record.found ? `"${record.item.name}"` : `project ${id}`;
    }
    default:
      return assertNever(kind);
  }
}

export async function containerOutput(
  read: () => Promise<Outcome<string>>,
): Promise<{ known: true; text: OutsideText } | { known: false; cause: string }> {
  const result = await read();
  switch (result.kind) {
    case "success":
      return { known: true, text: outsideText(result.value, "agent") };
    case "failure":
    case "unknown":
      return { known: false, cause: result.message };
    default:
      return assertNever(result);
  }
}
