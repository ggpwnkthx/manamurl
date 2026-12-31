import { afterEach, expect, test } from "bun:test";
import { z } from "zod";
import type { Logger } from "../controller/diagnostics/logger";
import { type RunningServer, startServer } from "../server/server";
import { defineMethod, METHODS, type MethodClass } from "../shared/api/method";
import { failure, unknown } from "../shared/outcome";
import { parseSecret, type Secret } from "../shared/secret";
import { type DropAnswerProxy, startDropAnswerProxy } from "../testing/drop-answer-proxy";
import { RecordingTarget } from "../testing/recording-target";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { createApiClient } from "./api-client";

const TOKEN_TEXT = "api-client-token";

const silentLogger: Logger = {
  log: () => undefined,
  setLevel: () => undefined,
};

const runningServers: RunningServer[] = [];
const proxies: DropAnswerProxy[] = [];

afterEach(async () => {
  for (const proxy of proxies.splice(0)) {
    await proxy.close();
  }
  for (const server of runningServers.splice(0)) {
    await server.stop();
  }
});

function testMethods(): void {
  const definitions: { name: string; methodClass: MethodClass; result: z.ZodType }[] = [
    { name: "test.read", methodClass: "read", result: z.unknown() },
    { name: "test.record", methodClass: "record", result: z.unknown() },
    { name: "test.outcome", methodClass: "read", result: z.unknown() },
    { name: "test.number", methodClass: "read", result: z.number() },
  ];
  for (const definition of definitions) {
    if (METHODS.has(definition.name)) {
      continue;
    }
    defineMethod({
      name: definition.name,
      class: definition.methodClass,
      params: z.object({ id: z.string() }),
      result: definition.result,
      what: `The test method ${definition.methodClass} failed.`,
    });
  }
}
testMethods();

function makeSecret(text: string): Secret {
  const parsed = parseSecret(text);
  if (parsed.kind !== "success") {
    throw new Error("The test token is empty.");
  }
  return parsed.value;
}

async function launchServer(target: RecordingTarget): Promise<RunningServer> {
  const started = await startServer({
    port: 0,
    clock: new TestClock(0),
    ids: new SequenceIdSource(),
    logger: silentLogger,
    token: { kind: "ready", token: makeSecret(TOKEN_TEXT) },
    target,
  });
  if (started.kind !== "success") {
    throw new Error(`The test server did not start: ${started.message}`);
  }
  runningServers.push(started.value);
  return started.value;
}

function clientFor(address: string) {
  return createApiClient(
    { address, token: makeSecret(TOKEN_TEXT) },
    new SequenceIdSource(),
    new TestClock(0),
  );
}

test("API-2: a call has the credential in its header and not in its address", async () => {
  const target = new RecordingTarget();
  const server = await launchServer(target);
  const proxy = await startDropAnswerProxy(server.url, "before");
  proxies.push(proxy);

  const client = clientFor(proxy.address);
  const result = await client.call("test.read", { id: "a" });

  expect(result.kind).toBe("success");
  expect(proxy.seen[0]?.headers.authorization).toBe(`Bearer ${TOKEN_TEXT}`);
  expect(proxy.seen[0]?.path).toBe("/api/test.read");
  expect(proxy.seen[0]?.path).not.toContain(TOKEN_TEXT);
  expect(proxy.address).not.toContain(TOKEN_TEXT);

  // A proxy of the environment must not get the call, because the call has the token.
  const other = await startDropAnswerProxy(server.url, "before");
  proxies.push(other);
  const names = ["HTTP_PROXY", "http_proxy", "NO_PROXY", "no_proxy"];
  const before = names.map((name) => [name, process.env[name]] as const);
  try {
    process.env.HTTP_PROXY = other.address;
    process.env.http_proxy = other.address;
    delete process.env.NO_PROXY;
    delete process.env.no_proxy;
    expect((await client.call("test.read", { id: "b" })).kind).toBe("success");
  } finally {
    for (const [name, value] of before) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  }
  expect(other.seen).toHaveLength(0);
  expect(proxy.seen).toHaveLength(2);
});

test("API-14: a lost answer is not known", async () => {
  for (const mode of ["before", "middle"] as const) {
    const target = new RecordingTarget();
    const server = await launchServer(target);
    const proxy = await startDropAnswerProxy(server.url, mode);
    proxies.push(proxy);
    proxy.dropNext(1);

    const client = clientFor(proxy.address);
    const result = await client.call("test.record", { id: "a" });

    expect(result.kind).toBe("unknown");
    expect(target.calls).toHaveLength(1);
  }
});

test("API-14: an incorrect answer is not known", async () => {
  const bodies = ["{}", "hello", '{"result":"x"}'];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      const body = bodies.shift() ?? "";
      return new Response(body, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });
  try {
    const client = clientFor(server.url.origin);
    for (const method of ["test.read", "test.read", "test.number"]) {
      const result = await client.call(method, { id: "a" });
      expect(result.kind).toBe("unknown");
      if (result.kind === "unknown") {
        expect(result.cause).toBe("bad_answer");
      }
    }
  } finally {
    await server.stop(true);
  }
});

test("API-14: the outcome of an error decides", async () => {
  const target = new RecordingTarget();
  const server = await launchServer(target);
  const client = clientFor(server.url);

  target.answers.set("test.outcome", async () => failure("name-in-use", "x"));
  const refused = await client.call("test.outcome", { id: "a" });
  expect(refused.kind).toBe("failure");
  if (refused.kind === "failure") {
    expect(refused.reason).toBe("name-in-use");
  }

  target.answers.set("test.outcome", async () => unknown("timeout", "x"));
  const notKnown = await client.call("test.outcome", { id: "a" });
  expect(notKnown.kind).toBe("unknown");
  expect(notKnown.error?.outcome).toBe("not known");
});
