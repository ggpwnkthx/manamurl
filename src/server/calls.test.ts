import { afterEach, expect, test } from "bun:test";
import { connect } from "node:net";
import { z } from "zod";
import type { Logger } from "../controller/diagnostics/logger";
import { defineMethod, type MethodClass } from "../shared/api/method";
import { parseSecret, type Secret } from "../shared/secret";
import { RecordingTarget } from "../testing/recording-target";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { type RunningServer, startServer } from "./server";
import type { TokenState } from "./token";

const CLASSES: MethodClass[] = ["read", "record", "host", "external", "delivery"];
const TOKEN_TEXT = "test-token";

const params = z.object({ id: z.string() });
for (const methodClass of CLASSES) {
  defineMethod({
    name: `test.${methodClass}`,
    class: methodClass,
    params,
    result: z.unknown(),
    what: `The test method ${methodClass} failed.`,
  });
}
defineMethod({
  name: "test.empty",
  class: "read",
  params: z.object({}),
  result: z.unknown(),
  what: "The test method failed.",
});

const silentLogger: Logger = {
  log: () => undefined,
  setLevel: () => undefined,
};

const runningServers: RunningServer[] = [];

afterEach(async () => {
  for (const server of runningServers.splice(0)) {
    await server.stop();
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
): Promise<RunningServer> {
  const started = await startServer({
    port: 0,
    clock: new TestClock(0),
    ids: new SequenceIdSource(),
    logger: silentLogger,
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
