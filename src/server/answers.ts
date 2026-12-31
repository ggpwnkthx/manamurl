import type { ApiError } from "../shared/api/errors";
import { NEXT_STEP } from "../shared/api/errors";
import type { MethodDefinition } from "../shared/api/method";
import { assertNever, Bug } from "../shared/bug";
import { ERROR_CODES, type ErrorCode } from "../shared/errors/error-codes";
import { makeError } from "../shared/errors/error-message";
import type { Outcome } from "../shared/outcome";
import { type OutsideSource, OutsideText } from "../shared/outside-text";

function errorBody(input: {
  what: string;
  cause: string;
  code: ErrorCode;
  outcome: "failure" | "not known";
  request: string;
  external?: string;
  details?: Record<string, unknown>;
}): ApiError {
  const body = makeError({
    code: input.code,
    outcome: input.outcome,
    what: input.what,
    cause: { known: true, text: input.cause },
    next: NEXT_STEP[input.code],
    request: input.request,
    ...(input.external === undefined ? {} : { external: input.external }),
  });
  if (input.details === undefined) {
    return body;
  }
  return { ...body, details: input.details };
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function encodeValue(
  value: unknown,
  path: string,
  outside: Record<string, OutsideSource>,
): unknown {
  if (value instanceof OutsideText) {
    if (outside[path] !== value.source) {
      throw new Bug(`Outside text of ${value.source} is not permitted at ${path}.`);
    }
    return value.raw;
  }
  if (Array.isArray(value)) {
    return value.map((item) => encodeValue(item, path, outside));
  }
  if (typeof value === "object" && value !== null) {
    // A Secret and a Date have a text form of their own. A copy of their fields would show the secret.
    if ("toJSON" in value && typeof value.toJSON === "function") {
      return value;
    }
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      const itemPath = path === "" ? key : `${path}.${key}`;
      result[key] = encodeValue(item, itemPath, outside);
    }
    return result;
  }
  return value;
}

export function encodeResult(method: MethodDefinition, value: unknown): unknown {
  const outside: Record<string, OutsideSource> = method.outside ?? {};
  return encodeValue(value, "", outside);
}

export function answerFor(
  outcome: Outcome<unknown, ErrorCode>,
  method: MethodDefinition,
  request: string,
): Response {
  switch (outcome.kind) {
    case "success": {
      const value = outcome.value === undefined ? null : encodeResult(method, outcome.value);
      return jsonResponse({ result: value }, 200);
    }
    case "failure": {
      const body = errorBody({
        what: method.what,
        cause: outcome.message,
        code: outcome.reason,
        outcome: "failure",
        request,
        ...(outcome.externalText === undefined ? {} : { external: outcome.externalText }),
      });
      return jsonResponse({ error: body }, ERROR_CODES[outcome.reason]);
    }
    case "unknown": {
      const code = method.unanswered ?? "result-not-known";
      const body = errorBody({
        what: method.what,
        cause: outcome.message,
        code,
        outcome: "not known",
        request,
        ...(outcome.externalText === undefined ? {} : { external: outcome.externalText }),
      });
      return jsonResponse({ error: body }, 500);
    }
    default:
      return assertNever(outcome);
  }
}

export function refusal(
  code: ErrorCode,
  cause: string,
  request: string,
  details?: Record<string, unknown>,
): Response {
  const body = errorBody({
    what: "The server refused the request.",
    cause,
    code,
    outcome: "failure",
    request,
    ...(details === undefined ? {} : { details }),
  });
  return jsonResponse({ error: body }, ERROR_CODES[code]);
}
