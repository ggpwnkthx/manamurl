import { type ApiError, apiErrorSchema } from "../shared/api/errors";
import { METHODS, type MethodDefinition } from "../shared/api/method";
import type { Clock } from "../shared/clock";
import type { ErrorCode } from "../shared/errors/error-codes";
import type { IdSource } from "../shared/id-source";
import { failure, type Outcome, success, unknown } from "../shared/outcome";
import { newOperationId } from "../shared/records/identifiers";
import type { Secret } from "../shared/secret";

const API_VERSION = "1";
const DEFAULT_TIMEOUT_MS = 60000;
const NO_ANSWER_TEXT = "The server did not answer.";
const TIMEOUT_TEXT = "The server did not answer before the time limit.";
const CONNECTION_LOST_TEXT = "The connection ended before the answer.";
const BAD_ANSWER_TEXT = "The answer of the server is not correct.";

export type ServerConnection = { address: string; token: Secret };

export interface ApiClient {
  call(
    method: string,
    params: object,
    options?: { operation?: string; timeoutMs?: number },
  ): Promise<Outcome<unknown, ErrorCode> & { error?: ApiError }>;
}

type FetchAnswer = { status: number; body: string };

function hexOf(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += byte.toString(16).padStart(2, "0");
  }
  return text;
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

function sendRequest(
  url: string,
  headers: Record<string, string>,
  body: string,
  timeoutMs: number,
  clock: Clock,
): Promise<Outcome<FetchAnswer, never>> {
  return new Promise<Outcome<FetchAnswer, never>>((resolve) => {
    let settled = false;
    let cancelTimer = (): void => {};
    const controller = new AbortController();
    const finish = (outcome: Outcome<FetchAnswer, never>): void => {
      if (settled) {
        return;
      }
      settled = true;
      cancelTimer();
      resolve(outcome);
    };
    cancelTimer = clock.after(timeoutMs, () => {
      finish(unknown("timeout", TIMEOUT_TEXT));
      controller.abort();
    });
    // The request has the token, so it must not go to a proxy of the environment.
    void fetch(url, { method: "POST", headers, body, signal: controller.signal, proxy: false })
      .then(async (response) => {
        try {
          const text = await response.text();
          finish(success({ status: response.status, body: text }));
        } catch {
          finish(unknown("connection_lost", CONNECTION_LOST_TEXT));
        }
      })
      .catch(() => {
        finish(unknown("no_answer", NO_ANSWER_TEXT));
      });
  });
}

function interpretAnswer(
  answer: FetchAnswer,
  definition: MethodDefinition | undefined,
): Outcome<unknown, ErrorCode> & { error?: ApiError } {
  const body = parseJsonObject(answer.body);
  if (answer.status === 200 && body !== undefined && definition !== undefined && "result" in body) {
    const parsed = definition.result.safeParse(body.result);
    if (parsed.success) {
      return success(parsed.data);
    }
    return unknown("bad_answer", BAD_ANSWER_TEXT);
  }
  if (body !== undefined && "error" in body) {
    const parsed = apiErrorSchema.safeParse(body.error);
    if (parsed.success) {
      const error = parsed.data;
      if (error.outcome === "failure") {
        return { ...failure(error.code, error.cause), error };
      }
      return { ...unknown("no_answer", error.cause), error };
    }
  }
  return unknown("bad_answer", BAD_ANSWER_TEXT);
}

export function createApiClient(
  connection: ServerConnection,
  ids: IdSource,
  clock: Clock,
): ApiClient {
  const clientId = hexOf(ids.randomBytes(16));
  const authorization = `Bearer ${connection.token.reveal()}`;
  const baseAddress = connection.address.endsWith("/")
    ? connection.address.slice(0, -1)
    : connection.address;

  return {
    async call(method, params, options) {
      const definition = METHODS.get(method);
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: authorization,
        "Manamurl-Version": API_VERSION,
        "Manamurl-Client": clientId,
      };
      if (definition?.class !== "read") {
        headers["Manamurl-Operation"] = options?.operation ?? newOperationId(ids, clock);
      }
      const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
      const answer = await sendRequest(
        `${baseAddress}/api/${method}`,
        headers,
        JSON.stringify(params),
        timeoutMs,
        clock,
      );
      if (answer.kind !== "success") {
        return answer;
      }
      return interpretAnswer(answer.value, definition);
    },
  };
}
