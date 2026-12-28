import { Bug } from "../bug";
import { outsideText, stripControlCharacters } from "../outside-text";
import type { ErrorCode } from "./error-codes";

export type ErrorBody = {
  code: ErrorCode;
  outcome: "failure" | "not known";
  what: string;
  cause: string;
  next: string;
  request: string;
  external?: string;
};

export type ErrorCause = { known: true; text: string } | { known: false };

function causeText(cause: ErrorCause, request: string): string {
  if (cause.known) {
    return cause.text;
  }
  return `The cause is not known. Request ${request} has the details in the log.`;
}

export function makeError(input: Omit<ErrorBody, "cause"> & { cause: ErrorCause }): ErrorBody {
  const cause = causeText(input.cause, input.request);
  if (input.what.trim() === "") {
    throw new Bug("The error has no what.");
  }
  if (cause.trim() === "") {
    throw new Bug("The error has no cause.");
  }
  if (input.next.trim() === "") {
    throw new Bug("The error has no next step.");
  }

  const body: ErrorBody = {
    code: input.code,
    outcome: input.outcome,
    what: input.what,
    cause,
    next: input.next,
    request: input.request,
  };
  if (input.external !== undefined) {
    body.external = stripControlCharacters(outsideText(input.external, "service"));
  }
  return body;
}

export function renderError(body: ErrorBody): string {
  const lines = [
    body.what,
    `Cause: ${body.cause}`,
    `Next step: ${body.next}`,
    `Code: ${body.code}. Request: ${body.request}.`,
  ];
  if (body.external !== undefined) {
    const external = stripControlCharacters(outsideText(body.external, "service"));
    for (const line of external.split("\n")) {
      lines.push(`> ${line}`);
    }
  }
  return lines.join("\n");
}
