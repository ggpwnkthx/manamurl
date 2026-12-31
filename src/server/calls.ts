import type { Logger } from "../controller/diagnostics/logger";
import {
  newRequestId,
  reportError,
  unexpectedError,
} from "../controller/diagnostics/request-errors";
import { type CallTarget, METHODS } from "../shared/api/method";
import type { ErrorCode } from "../shared/errors/error-codes";
import type { ErrorBody } from "../shared/errors/error-message";
import type { IdSource } from "../shared/id-source";
import type { Outcome } from "../shared/outcome";
import { parseSecret } from "../shared/secret";
import { answerFor, refusal } from "./answers";
import type { TokenState } from "./token";

export type CallDeps = {
  token: TokenState;
  target: CallTarget;
  ids: IdSource;
  logger: Logger;
};

const AUTHORIZATION_PATTERN = /^Bearer ([A-Za-z0-9_-]+)$/;

function isJsonContentType(contentType: string | null): boolean {
  if (contentType === null) {
    return false;
  }
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}

function parseJsonObject(text: string): Record<string, unknown> | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

function credentialAllowed(request: Request, token: TokenState): boolean {
  const header = request.headers.get("Authorization");
  const match = header === null ? null : AUTHORIZATION_PATTERN.exec(header);
  const text = match?.[1];
  if (text === undefined) {
    return false;
  }
  if (token.kind !== "ready") {
    return false;
  }
  const presented = parseSecret(text);
  if (presented.kind !== "success") {
    return false;
  }
  return token.token.equals(presented.value);
}

async function reportResponse(response: Response, logger: Logger): Promise<Response> {
  if (response.status === 200) {
    return response;
  }
  const body = (await response.clone().json()) as { error?: ErrorBody };
  if (body.error !== undefined) {
    reportError(logger, body.error);
  }
  return response;
}

export async function handleCall(request: Request, deps: CallDeps): Promise<Response> {
  const requestId = newRequestId(deps.ids);

  if (request.method !== "POST") {
    return reportResponse(
      refusal("verb-not-correct", "The HTTP verb is not POST.", requestId),
      deps.logger,
    );
  }
  if (!credentialAllowed(request, deps.token)) {
    return reportResponse(
      refusal("token-not-valid", "The server token is absent or not correct.", requestId),
      deps.logger,
    );
  }
  const url = new URL(request.url);
  const methodName = url.pathname.slice("/api/".length);
  const definition = METHODS.get(methodName);
  if (definition === undefined) {
    return reportResponse(
      refusal("method-not-known", "The server has no such route or method.", requestId),
      deps.logger,
    );
  }
  if (!isJsonContentType(request.headers.get("Content-Type"))) {
    return reportResponse(
      refusal("json-not-valid", "The content type is not application/json.", requestId),
      deps.logger,
    );
  }
  const raw = await request.text();
  const body = parseJsonObject(raw);
  if (body === undefined) {
    return reportResponse(
      refusal("json-not-valid", "The body is not one JSON object.", requestId),
      deps.logger,
    );
  }
  const parsed = definition.params.safeParse(body);
  if (!parsed.success) {
    return reportResponse(
      refusal("parameter-not-valid", "The parameters are not valid.", requestId),
      deps.logger,
    );
  }

  let response: Response;
  try {
    const outcome: Outcome<unknown, ErrorCode> = await deps.target.call(methodName, parsed.data, {
      request: requestId,
      client: "",
    });
    response = answerFor(outcome, definition, requestId);
  } catch (error) {
    const errorBody = unexpectedError(deps.logger, requestId, definition.what, error);
    return new Response(JSON.stringify({ error: errorBody }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  return reportResponse(response, deps.logger);
}
