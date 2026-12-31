import { afterEach, expect, test } from "bun:test";
import type { IdSource } from "../shared/id-source";
import type { LogInput } from "../shared/log/log-entry";
import { parseSecret, type Secret } from "../shared/secret";
import { RecordingTarget } from "../testing/recording-target";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { type RunningServer, startServer } from "./server";
import { CODE_LIFETIME_MS, SignInCodes } from "./sign-in";
import type { TokenState } from "./token";

const TOKEN_TEXT = "sign-in-test-token";

const runningServers: RunningServer[] = [];

afterEach(async () => {
  for (const server of runningServers.splice(0)) {
    await server.stop();
  }
});

function makeSecret(text = TOKEN_TEXT): Secret {
  const parsed = parseSecret(text);
  if (parsed.kind !== "success") {
    throw new Error("The test token is empty.");
  }
  return parsed.value;
}

function readyToken(text = TOKEN_TEXT): TokenState {
  return { kind: "ready", token: makeSecret(text) };
}

function recordingLogger(): {
  logger: { log(input: LogInput): void; setLevel(): void };
  entries: LogInput[];
} {
  const entries: LogInput[] = [];
  return {
    entries,
    logger: {
      log(input: LogInput): void {
        entries.push(input);
      },
      setLevel(): void {
        // The test logger keeps every entry.
      },
    },
  };
}

async function launch(
  options: {
    clock?: TestClock;
    ids?: IdSource;
    logger?: { log(input: LogInput): void; setLevel(): void };
    token?: TokenState;
    target?: RecordingTarget;
  } = {},
): Promise<RunningServer> {
  const started = await startServer({
    port: 0,
    clock: options.clock ?? new TestClock(0),
    ids: options.ids ?? new SequenceIdSource(),
    logger: options.logger ?? recordingLogger().logger,
    token: options.token ?? readyToken(),
    target: options.target ?? new RecordingTarget(),
  });
  if (started.kind !== "success") {
    throw new Error(`The test server did not start: ${started.message}`);
  }
  runningServers.push(started.value);
  return started.value;
}

async function getCode(server: RunningServer, token = TOKEN_TEXT): Promise<string> {
  const response = await fetch(`${server.url}/api/login.code`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { result: { code: string } };
  return body.result.code;
}

function exchange(
  server: RunningServer,
  code: string,
  headers: Record<string, string> = {},
): Promise<Response> {
  return fetch(`${server.url}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ code }),
  });
}

test("API-3 CMP-14: a code gives the token exactly one time", async () => {
  const target = new RecordingTarget();
  const { logger, entries } = recordingLogger();
  const server = await launch({ target, logger });

  const code = await getCode(server);
  const first = await exchange(server, code);
  expect(first.status).toBe(200);
  const firstBody = (await first.json()) as { token: string };
  expect(firstBody.token).toBe(TOKEN_TEXT);

  const second = await exchange(server, code);
  expect(second.status).toBe(401);
  const secondBody = (await second.json()) as { error: { request: string; code: string } };
  expect(secondBody.error.code).toBe("code-not-valid");

  const nextCode = await getCode(server);
  const together = await Promise.all([exchange(server, nextCode), exchange(server, nextCode)]);
  const statuses = together.map((response) => response.status).sort();
  expect(statuses).toEqual([200, 401]);
  expect(target.calls).toHaveLength(0);

  const foreign = await fetch(`${server.url}/api/login.code`, {
    method: "POST",
    headers: {
      Origin: "http://evil.example",
      Authorization: `Bearer ${TOKEN_TEXT}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  expect(foreign.status).toBe(403);
  const foreignBody = (await foreign.json()) as {
    error: { request: string; code: string };
  };
  expect(foreignBody.error.code).toBe("origin-not-permitted");

  const loggedRequest = (request: string, code: string): boolean =>
    entries.some((entry) => entry.request === request && entry.code === code);
  expect(loggedRequest(foreignBody.error.request, "origin-not-permitted")).toBe(true);
  expect(loggedRequest(secondBody.error.request, "code-not-valid")).toBe(true);

  const loggedText = JSON.stringify(entries);
  expect(loggedText).not.toContain(code);
  expect(loggedText).not.toContain(nextCode);
  expect(loggedText).not.toContain(TOKEN_TEXT);
});

test("CMP-14: a code ends after 10 minutes", async () => {
  expect(CODE_LIFETIME_MS).toBe(600000);
  const clock = new TestClock(0);
  const server = await launch({ clock });

  const code = await getCode(server);
  clock.advance(599999);
  const fresh = await exchange(server, code);
  expect(fresh.status).toBe(200);
  expect(((await fresh.json()) as { token: string }).token).toBe(TOKEN_TEXT);

  const nextCode = await getCode(server);
  clock.advance(600000);
  const old = await exchange(server, nextCode);
  expect(old.status).toBe(401);
  const body = (await old.json()) as { error: { code: string } };
  expect(body.error.code).toBe("code-not-valid");
});

test("API-34: a code has 18 random bytes as base64url", () => {
  const base = new SequenceIdSource();
  const counts: number[] = [];
  const ids: IdSource = {
    randomId(length: number): string {
      return base.randomId(length);
    },
    randomBytes(count: number): Uint8Array {
      counts.push(count);
      return base.randomBytes(count);
    },
  };
  const codes = new SignInCodes(new TestClock(0), ids);
  const code = codes.issue();
  expect(counts).toEqual([18]);
  expect(code).toMatch(/^[A-Za-z0-9_-]{24}$/);
});

test("API-58: exchange 11 of one address in a minute is refused", async () => {
  const clock = new TestClock(0);
  const server = await launch({ clock });
  const code = await getCode(server);

  for (let index = 0; index < 10; index++) {
    const response = await exchange(server, `incorrect-${index}`);
    expect(response.status).toBe(401);
  }
  const blocked = await exchange(server, code);
  expect(blocked.status).toBe(429);
  expect(blocked.headers.get("retry-after")).toBe("60");
  const blockedBody = (await blocked.json()) as { error: { code: string } };
  expect(blockedBody.error.code).toBe("rate-limit");

  const direct = new SignInCodes(clock, new SequenceIdSource());
  for (let index = 0; index < 10; index++) {
    direct.exchange(`incorrect-${index}`, "127.0.0.1");
  }
  const otherCode = direct.issue();
  const other = direct.exchange(otherCode, "127.0.0.2");
  expect(other.kind).toBe("success");

  clock.advance(60000);
  const after = await exchange(server, code);
  expect(after.status).toBe(200);
  expect(((await after.json()) as { token: string }).token).toBe(TOKEN_TEXT);
});

test("API-9: answers with a token or a code are not cached", async () => {
  const server = await launch();

  const codeResponse = await fetch(`${server.url}/api/login.code`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN_TEXT}`,
      "Content-Type": "application/json",
    },
    body: "{}",
  });
  expect(codeResponse.status).toBe(200);
  expect(codeResponse.headers.get("cache-control")).toBe("no-store");
  const codeBody = (await codeResponse.json()) as { result: { code: string } };

  const refusedCode = await fetch(`${server.url}/api/login.code`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  expect(refusedCode.status).toBe(401);
  expect(refusedCode.headers.get("cache-control")).toBe("no-store");

  const tokenResponse = await exchange(server, codeBody.result.code);
  expect(tokenResponse.status).toBe(200);
  expect(tokenResponse.headers.get("cache-control")).toBe("no-store");

  const refusedToken = await exchange(server, "not-a-code");
  expect(refusedToken.status).toBe(401);
  expect(refusedToken.headers.get("cache-control")).toBe("no-store");
});

test("API-7: a form cannot use up a code", async () => {
  const server = await launch();
  const code = await getCode(server);

  const form = await fetch(`${server.url}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `code=${encodeURIComponent(code)}`,
  });
  expect(form.status).toBe(400);
  const formBody = (await form.json()) as { error: { code: string } };
  expect(formBody.error.code).toBe("json-not-valid");

  const exchanged = await exchange(server, code);
  expect(exchanged.status).toBe(200);
  expect(((await exchanged.json()) as { token: string }).token).toBe(TOKEN_TEXT);
});

test("API-35: a token that cannot be read refuses the sign-in with the cause", async () => {
  const secret = makeSecret();
  const token: TokenState = { kind: "ready", token: secret };
  const server = await launch({ token });
  const code = await getCode(server);

  Object.assign(token, {
    kind: "closed",
    cause: "The contact file is not correct.",
  });
  const refused = await exchange(server, code);
  expect(refused.status).toBe(500);
  const refusedBody = (await refused.json()) as {
    error: { code: string; cause: string };
  };
  expect(refusedBody.error.code).toBe("file-not-readable");
  expect(refusedBody.error.cause).toBe("The contact file is not correct.");

  Object.assign(token, { kind: "ready", token: secret });
  const accepted = await exchange(server, code);
  expect(accepted.status).toBe(200);
  expect(((await accepted.json()) as { token: string }).token).toBe(TOKEN_TEXT);
});
