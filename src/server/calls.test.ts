import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { createLogger, type Logger } from "../controller/diagnostics/logger";
import { createSecretRegistry } from "../controller/diagnostics/redact";
import { defineMethod, METHODS, type MethodClass } from "../shared/api/method";
import { parseSecret, type Secret } from "../shared/secret";
import { RecordingTarget } from "../testing/recording-target";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { type RunningServer, startServer } from "./server";
import type { TokenState } from "./token";

const CLASSES: MethodClass[] = ["read", "record", "host", "external", "delivery"];
const TOKEN_TEXT = "test-token";

const params = z.object({ id: z.string() });
for (const methodClass of CLASSES) {
  const name = `test.${methodClass}`;
  if (!METHODS.has(name)) {
    defineMethod({
      name,
      class: methodClass,
      params,
      result: z.unknown(),
      what: `The test method ${methodClass} failed.`,
    });
  }
}
if (!METHODS.has("test.empty")) {
  defineMethod({
    name: "test.empty",
    class: "read",
    params: z.object({}),
    result: z.unknown(),
    what: "The test method failed.",
  });
}

const silentLogger: Logger = {
  log: () => undefined,
  setLevel: () => undefined,
};

const runningServers: RunningServer[] = [];
const directories: string[] = [];

afterEach(async () => {
  for (const server of runningServers.splice(0)) {
    await server.stop();
  }
  for (const directory of directories.splice(0)) {
    rmSync(directory, { force: true, recursive: true });
  }
});

function makeSecret(text: string): Secret {
  const parsed = parseSecret(text);
  if (parsed.kind !== "success") {
    throw new Error("The test token is empty.");
  }
  return parsed.value;
}

function readyToken(text = TOKEN_TEXT): TokenState {
  return { kind: "ready", token: makeSecret(text) };
}

async function launch(
  target: RecordingTarget,
  token: TokenState = readyToken(),
  logger: Logger = silentLogger,
): Promise<RunningServer> {
  const started = await startServer({
    port: 0,
    clock: new TestClock(0),
    ids: new SequenceIdSource(),
    logger,
    token,
    target,
  });
  if (started.kind !== "success") {
    throw new Error(`The test server did not start: ${started.message}`);
  }
  runningServers.push(started.value);
  return started.value;
}

function authorizedHeaders(token = TOKEN_TEXT): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

function rawRequest(port: number, raw: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let answer = "";
    const socket = connect({ host: "127.0.0.1", port }, () => {
      socket.write(raw);
    });
    socket.on("data", (chunk) => {
      answer += chunk.toString();
    });
    socket.on("end", () => {
      resolve(answer);
    });
    socket.on("error", (error) => {
      reject(error);
    });
  });
}

test("CMP-4: a valid call of each class goes to the controller", async () => {
  const target = new RecordingTarget();
  const server = await launch(target);
  for (const methodClass of CLASSES) {
    const response = await fetch(`${server.url}/api/test.${methodClass}`, {
      method: "POST",
      headers: authorizedHeaders(),
      body: JSON.stringify({ id: "a" }),
    });
    expect(response.status).toBe(200);
    const expected = target.calls.find((entry) => entry.method === `test.${methodClass}`);
    expect(expected?.params).toEqual({ id: "a" });
    expect(target.calls).toHaveLength(CLASSES.indexOf(methodClass) + 1);
  }
});

test("CMP-12: a call without the correct token is refused", async () => {
  const target = new RecordingTarget();
  const server = await launch(target);

  const noHeader = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "a" }),
  });
  expect(noHeader.status).toBe(401);
  expect(target.calls).toHaveLength(0);

  const wrongToken = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: authorizedHeaders("test-toker"),
    body: JSON.stringify({ id: "a" }),
  });
  expect(wrongToken.status).toBe(401);
  expect(target.calls).toHaveLength(0);

  const correct = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: authorizedHeaders(),
    body: JSON.stringify({ id: "a" }),
  });
  expect(correct.status).toBe(200);
  expect(target.calls).toHaveLength(1);

  const closedTarget = new RecordingTarget();
  const closedServer = await launch(closedTarget, { kind: "closed", cause: "No token." });
  const closed = await fetch(`${closedServer.url}/api/test.read`, {
    method: "POST",
    headers: authorizedHeaders(),
    body: JSON.stringify({ id: "a" }),
  });
  expect(closed.status).toBe(401);
  expect(closedTarget.calls).toHaveLength(0);
});

test("API-36: two headers or a header without Bearer are refused before the compare", async () => {
  const secret = makeSecret(TOKEN_TEXT);
  let comparisons = 0;
  secret.equals = () => {
    comparisons += 1;
    return true;
  };
  const target = new RecordingTarget();
  const server = await launch(target, { kind: "ready", token: secret });

  const body = JSON.stringify({ id: "a" });
  const raw = [
    "POST /api/test.read HTTP/1.1",
    `Host: 127.0.0.1:${server.port}`,
    `Authorization: Bearer ${TOKEN_TEXT}`,
    `Authorization: Bearer ${TOKEN_TEXT}`,
    "Content-Type: application/json",
    `Content-Length: ${Buffer.byteLength(body)}`,
    "Connection: close",
    "",
    body,
  ].join("\r\n");
  const answer = await rawRequest(server.port, raw);
  expect(answer.startsWith("HTTP/1.1 401")).toBe(true);

  const withoutBearer = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: { Authorization: TOKEN_TEXT, "Content-Type": "application/json" },
    body,
  });
  expect(withoutBearer.status).toBe(401);
  expect(comparisons).toBe(0);
  expect(target.calls).toHaveLength(0);
});

test("API-10: only POST with a JSON object is accepted", async () => {
  const target = new RecordingTarget();
  const server = await launch(target);

  const get = await fetch(`${server.url}/api/test.read`, {
    method: "GET",
    headers: authorizedHeaders(),
  });
  expect(get.status).toBe(405);

  for (const body of ["[1]", "{"]) {
    const response = await fetch(`${server.url}/api/test.read`, {
      method: "POST",
      headers: authorizedHeaders(),
      body,
    });
    expect(response.status).toBe(400);
  }

  const form = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN_TEXT}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "id=a",
  });
  expect(form.status).toBe(400);
  expect(target.calls).toHaveLength(0);

  const empty = await fetch(`${server.url}/api/test.empty`, {
    method: "POST",
    headers: authorizedHeaders(),
    body: "{}",
  });
  expect(empty.status).toBe(200);
});

test("API-11: the method and the parameters are examined first", async () => {
  const target = new RecordingTarget();
  const server = await launch(target);

  const unknown = await fetch(`${server.url}/api/test.none`, {
    method: "POST",
    headers: authorizedHeaders(),
    body: "{}",
  });
  expect(unknown.status).toBe(404);

  const invalid = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: authorizedHeaders(),
    body: JSON.stringify({ id: 5 }),
  });
  expect(invalid.status).toBe(400);
  expect(target.calls).toHaveLength(0);
});

test("CMP-38: an error in one request does not stop the others", async () => {
  const target = new RecordingTarget();
  target.answers.set("test.read", async () => {
    throw new Error("path /secret");
  });
  const server = await launch(target);

  const failed = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: authorizedHeaders(),
    body: JSON.stringify({ id: "a" }),
  });
  expect(failed.status).toBe(500);
  const failedText = await failed.text();
  expect(failedText).not.toContain("/secret");
  const failedBody = JSON.parse(failedText) as { error: { code: string } };
  expect(failedBody.error.code).toBe("internal-error");

  const body = JSON.stringify({ id: "b" });
  const raw = [
    "POST /api/test.record HTTP/1.1",
    `Host: 127.0.0.1:${server.port}`,
    `Authorization: Bearer ${TOKEN_TEXT}`,
    "Content-Type: application/json",
    `Content-Length: ${Buffer.byteLength(body)}`,
    "Connection: close",
    "",
    body,
  ].join("\r\n");
  const next = await rawRequest(server.port, raw);
  expect(next.startsWith("HTTP/1.1 200")).toBe(true);
});

test("DGN-4: the log entry has the request identifier of the answer", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-calls-"));
  directories.push(directory);
  const logFile = join(directory, "controller.log");
  const logger = createLogger({
    file: logFile,
    component: "server",
    clock: new TestClock(0),
    registry: createSecretRegistry(),
    onLogFailure: () => undefined,
  });
  const target = new RecordingTarget();
  const server = await launch(target, readyToken(), logger);

  const response = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: authorizedHeaders("test-toker"),
    body: JSON.stringify({ id: "a" }),
  });
  expect(response.status).toBe(401);
  const body = (await response.json()) as { error: { request: string } };
  expect(body.error.request).toMatch(/^[0-9a-f]{6}$/);

  const lines = (await Bun.file(logFile).text()).trim().split("\n");
  expect(lines).toHaveLength(1);
  const entry = JSON.parse(lines[0] ?? "") as { request?: string; code?: string };
  expect(entry.request).toBe(body.error.request);
  expect(entry.code).toBe("token-not-valid");
});

test("API-2: the call context has the client and the operation", async () => {
  const target = new RecordingTarget();
  const server = await launch(target);

  const withHeaders = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: {
      ...authorizedHeaders(),
      "Manamurl-Client": "c1",
      "Manamurl-Operation": "o1",
    },
    body: JSON.stringify({ id: "a" }),
  });
  expect(withHeaders.status).toBe(200);
  expect(target.calls[0]?.context.client).toBe("c1");
  expect(target.calls[0]?.context.operation).toBe("o1");

  const withoutHeaders = await fetch(`${server.url}/api/test.read`, {
    method: "POST",
    headers: authorizedHeaders(),
    body: JSON.stringify({ id: "a" }),
  });
  expect(withoutHeaders.status).toBe(200);
  const context = target.calls[1]?.context;
  expect(context?.client).toBe("");
  expect(context?.operation).toBeUndefined();
  expect(context !== undefined && "operation" in context).toBe(false);
});
