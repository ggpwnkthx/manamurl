import { afterEach, expect, test } from "bun:test";
import { connect } from "node:net";
import { z } from "zod";
import { defineMethod } from "../shared/api/method";
import { failure, success } from "../shared/outcome";
import { parseSecret } from "../shared/secret";
import { RecordingTarget } from "../testing/recording-target";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { type AddressList, windowAddresses } from "./origin";
import { type RunningServer, startServer } from "./server";
import type { TokenState } from "./token";

const TOKEN_TEXT = "origin-test-token";
const METHOD_NAME = "test.origin";

defineMethod({
  name: METHOD_NAME,
  class: "read",
  params: z.object({}),
  result: z.unknown(),
  what: "The origin test method failed.",
});

const silentLogger = {
  log: () => undefined,
  setLevel: () => undefined,
};

const runningServers: RunningServer[] = [];

afterEach(async () => {
  for (const server of runningServers.splice(0)) {
    await server.stop();
  }
});

function readyToken(): TokenState {
  const parsed = parseSecret(TOKEN_TEXT);
  if (parsed.kind !== "success") {
    throw new Error("The test token is empty.");
  }
  return { kind: "ready", token: parsed.value };
}

async function launch(target: RecordingTarget, addresses?: AddressList): Promise<RunningServer> {
  const started = await startServer({
    port: 0,
    clock: new TestClock(0),
    ids: new SequenceIdSource(),
    logger: silentLogger,
    token: readyToken(),
    target,
    ...(addresses === undefined ? {} : { addresses }),
  });
  if (started.kind !== "success") {
    throw new Error(`The test server did not start: ${started.message}`);
  }
  runningServers.push(started.value);
  return started.value;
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

function statusOf(answer: string): number {
  const line = answer.split("\r\n", 1)[0] ?? "";
  const parts = line.split(" ");
  return Number(parts[1]);
}

test("API-6: a foreign Host or Origin gives 403", async () => {
  const target = new RecordingTarget();
  const server = await launch(target);
  const body = JSON.stringify({});
  const headers = {
    Authorization: `Bearer ${TOKEN_TEXT}`,
    "Content-Type": "application/json",
  };

  const raw = [
    `POST /api/${METHOD_NAME} HTTP/1.1`,
    "Host: evil.example",
    `Authorization: Bearer ${TOKEN_TEXT}`,
    "Content-Type: application/json",
    `Content-Length: ${Buffer.byteLength(body)}`,
    "Connection: close",
    "",
    body,
  ].join("\r\n");
  const answer = await rawRequest(server.port, raw);
  expect(statusOf(answer)).toBe(403);

  const foreignOrigin = await fetch(`${server.url}/api/${METHOD_NAME}`, {
    method: "POST",
    headers: { ...headers, Origin: "http://evil.example" },
    body,
  });
  expect(foreignOrigin.status).toBe(403);

  const previewOrigin = await fetch(`${server.url}/api/${METHOD_NAME}`, {
    method: "POST",
    headers: { ...headers, Origin: `http://127.0.0.1:${server.port + 1}` },
    body,
  });
  expect(previewOrigin.status).toBe(403);

  expect(target.calls).toHaveLength(0);
});

test("API-7: no answer lets a different site read it", async () => {
  const target = new RecordingTarget();
  const server = await launch(target);
  const origin = "http://evil.example";

  const options = await fetch(`${server.url}/api/${METHOD_NAME}`, {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
  });
  expect(options.status).toBe(403);

  const call = await fetch(`${server.url}/api/${METHOD_NAME}`, {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: `Bearer ${TOKEN_TEXT}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  expect(call.status).toBe(403);

  const form = await fetch(`${server.url}/login`, {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "code=secret",
  });
  expect(form.status).toBe(403);

  for (const response of [options, call, form]) {
    for (const [name] of response.headers) {
      expect(name.toLowerCase().startsWith("access-control-")).toBe(false);
    }
  }
});

test("API-8: an address list that cannot be read refuses protected routes", async () => {
  const target = new RecordingTarget();
  let readable = false;
  let serverPort = 0;
  const addresses: AddressList = () =>
    readable
      ? success(windowAddresses("127.0.0.1", serverPort))
      : failure("not_readable", "no list");
  const server = await launch(target, addresses);
  serverPort = server.port;
  const origin = `http://127.0.0.1:${server.port}`;
  const body = JSON.stringify({});

  const call = await fetch(`${server.url}/api/${METHOD_NAME}`, {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: `Bearer ${TOKEN_TEXT}`,
      "Content-Type": "application/json",
    },
    body,
  });
  expect(call.status).toBe(403);

  const login = await fetch(`${server.url}/login`, {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "code=secret",
  });
  expect(login.status).toBe(403);

  const health = await fetch(`${server.url}/health`);
  expect(health.status).toBe(200);
  expect(target.calls).toHaveLength(0);

  readable = true;
  const restored = await fetch(`${server.url}/api/${METHOD_NAME}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN_TEXT}`,
      "Content-Type": "application/json",
    },
    body,
  });
  expect(restored.status).toBe(200);
});
