import type { Logger } from "../controller/diagnostics/logger";
import {
  newRequestId,
  reportError,
  unexpectedError,
} from "../controller/diagnostics/request-errors";
import { loginCode } from "../shared/api/login";
import { type CallTarget, METHODS } from "../shared/api/method";
import type { ErrorCode } from "../shared/errors/error-codes";
import type { ErrorBody } from "../shared/errors/error-message";
import type { IdSource } from "../shared/id-source";
import { type Outcome, success } from "../shared/outcome";
import { parseSecret } from "../shared/secret";
import { answerFor, refusal } from "./answers";
import type { SignInCodes } from "./sign-in";
import type { TokenState } from "./token";

export type CallDeps = {
  token: TokenState;
  target: CallTarget;
  ids: IdSource;
  logger: Logger;
  codes: SignInCodes;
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

export async function reportResponse(response: Response, logger: Logger): Promise<Response> {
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
  const url = new URL(request.url);
  const isLoginCode = url.pathname === "/api/login.code";
  const finish = async (response: Response): Promise<Response> => {
    const logged = await reportResponse(response, deps.logger);
    if (isLoginCode) {
      logged.headers.set("Cache-Control", "no-store");
    }
    return logged;
  };

  if (request.method !== "POST") {
    return finish(refusal("verb-not-correct", "The HTTP verb is not POST.", requestId));
  }
  if (!credentialAllowed(request, deps.token)) {
    return finish(
      refusal("token-not-valid", "The server token is absent or not correct.", requestId),
    );
  }
  const methodName = url.pathname.slice("/api/".length);
  const definition = METHODS.get(methodName);
  if (definition === undefined) {
    return finish(
      refusal("method-not-known", "The server has no such route or method.", requestId),
    );
  }
  if (!isJsonContentType(request.headers.get("Content-Type"))) {
    return finish(
      refusal("json-not-valid", "The content type is not application/json.", requestId),
    );
  }
  const raw = await request.text();
  const body = parseJsonObject(raw);
  if (body === undefined) {
    return finish(refusal("json-not-valid", "The body is not one JSON object.", requestId));
  }
  const parsed = definition.params.safeParse(body);
  if (!parsed.success) {
    return finish(refusal("parameter-not-valid", "The parameters are not valid.", requestId));
  }
  if (methodName === loginCode.name) {
    return finish(answerFor(success({ code: deps.codes.issue() }), definition, requestId));
  }

  let response: Response;
  try {
    const client = request.headers.get("Manamurl-Client") ?? "";
    const operation = request.headers.get("Manamurl-Operation");
    const context =
      operation === null
        ? { request: requestId, client }
        : { request: requestId, client, operation };
    const outcome: Outcome<unknown, ErrorCode> = await deps.target.call(
      methodName,
      parsed.data,
      context,
    );
    response = answerFor(outcome, definition, requestId);
  } catch (error) {
    const errorBody = unexpectedError(deps.logger, requestId, definition.what, error);
    return new Response(JSON.stringify({ error: errorBody }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  return finish(response);
}
