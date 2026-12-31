import type { Logger } from "../controller/diagnostics/logger";
import { newRequestId } from "../controller/diagnostics/request-errors";
import { type CallTarget, METHODS } from "../shared/api/method";
import { assertNever } from "../shared/bug";
import type { IdSource } from "../shared/id-source";
import { parseSecret } from "../shared/secret";
import type { TokenState } from "./token";

export type CallDeps = {
  token: TokenState;
  target: CallTarget;
  ids: IdSource;
  logger: Logger;
};

const AUTHORIZATION_PATTERN = /^Bearer ([A-Za-z0-9_-]+)$/;

function empty(status: number): Response {
  return new Response(null, { status });
}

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

export async function handleCall(request: Request, deps: CallDeps): Promise<Response> {
  if (request.method !== "POST") {
    return empty(405);
  }
  if (!credentialAllowed(request, deps.token)) {
    return empty(401);
  }
  const url = new URL(request.url);
  const methodName = url.pathname.slice("/api/".length);
  const definition = METHODS.get(methodName);
  if (definition === undefined) {
    return empty(404);
  }
  if (!isJsonContentType(request.headers.get("Content-Type"))) {
    return empty(400);
  }
  const raw = await request.text();
  const body = parseJsonObject(raw);
  if (body === undefined) {
    return empty(400);
  }
  const parsed = definition.params.safeParse(body);
  if (!parsed.success) {
    return empty(400);
  }
  const outcome = await deps.target.call(methodName, parsed.data, {
    request: newRequestId(deps.ids),
    client: "",
  });
  switch (outcome.kind) {
    case "success": {
      const value = outcome.value === undefined ? null : outcome.value;
      return new Response(JSON.stringify({ result: value }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    case "failure":
    case "unknown":
      return empty(500);
    default:
      return assertNever(outcome);
  }
}
