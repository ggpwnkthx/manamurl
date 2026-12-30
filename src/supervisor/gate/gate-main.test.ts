import { expect, test } from "bun:test";
import { connect } from "node:net";
import { resolve } from "node:path";
import { TestClock } from "../../testing/test-clock";
import { runGate } from "./gate-main";

function connectionRefused(hostname: string, port: number): Promise<boolean> {
  return new Promise((resolvePromise) => {
    const socket = connect({ host: hostname, port });
    socket.once("connect", () => {
      socket.destroy();
      resolvePromise(false);
    });
    socket.once("error", () => {
      socket.destroy();
      resolvePromise(true);
    });
  });
}

function connectionAccepted(hostname: string, port: number): Promise<boolean> {
  return new Promise((resolvePromise) => {
    const socket = connect({ host: hostname, port });
    socket.once("connect", () => {
      socket.destroy();
      resolvePromise(true);
    });
    socket.once("error", () => {
      socket.destroy();
      resolvePromise(false);
    });
  });
}

function requestAndRead(hostname: string, port: number, request: string): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    const socket = connect({ host: hostname, port });
    let response = "";
    socket.setEncoding("utf8");
    socket.once("connect", () => {
      socket.write(request);
    });
    socket.on("data", (chunk: string) => {
      response += chunk;
    });
    socket.once("end", () => {
      socket.destroy();
      resolvePromise(response);
    });
    socket.once("error", (error) => {
      socket.destroy();
      rejectPromise(error);
    });
  });
}

test("the gate refuses a start without rules", async () => {
  const invalidRules: (string | undefined)[] = [undefined, "", "{", '{"mode":"open"}'];
  for (const rules of invalidRules) {
    const env: Record<string, string | undefined> = {
      MANAMURL_GATE_SUBNET: "127.0.0.0/30",
    };
    if (rules !== undefined) {
      env.MANAMURL_GATE_RULES = rules;
    }
    const controller = new AbortController();
    const result = runGate(env, {
      clock: new TestClock(0),
      addresses: () => ["127.0.0.1"],
      signal: controller.signal,
    });
    controller.abort();
    expect(await result).toBe(1);
    expect(await connectionRefused("127.0.0.1", 3128)).toBe(true);
  }

  const controller = new AbortController();
  const result = runGate(
    { MANAMURL_GATE_RULES: '{"mode":"public"}' },
    {
      clock: new TestClock(0),
      addresses: () => ["127.0.0.1"],
      signal: controller.signal,
    },
  );
  controller.abort();
  expect(await result).toBe(1);
  expect(await connectionRefused("127.0.0.1", 3128)).toBe(true);
});

test("the gate listens only at its address in the subnet", async () => {
  const clock = new TestClock(0);
  let addresses = ["127.0.0.2", "127.0.1.1"];
  const controller = new AbortController();
  const done = runGate(
    {
      MANAMURL_GATE_SUBNET: "127.0.0.0/30",
      MANAMURL_GATE_RULES: '{"mode":"public"}',
    },
    {
      clock,
      addresses: () => addresses,
      signal: controller.signal,
    },
  );
  try {
    expect(await connectionAccepted("127.0.0.2", 3128)).toBe(true);
    expect(await connectionRefused("127.0.1.1", 3128)).toBe(true);

    addresses = ["127.0.0.1"];
    clock.advance(200);

    expect(await connectionRefused("127.0.0.2", 3128)).toBe(true);
    expect(await connectionRefused("127.0.1.1", 3128)).toBe(true);
    expect(await connectionAccepted("127.0.0.1", 3128)).toBe(true);
  } finally {
    controller.abort();
    expect(await done).toBe(0);
  }
});

test("the first gate refuses each request", async () => {
  const controller = new AbortController();
  const done = runGate(
    {
      MANAMURL_GATE_SUBNET: "127.0.0.0/30",
      MANAMURL_GATE_RULES: '{"mode":"public"}',
    },
    {
      clock: new TestClock(0),
      addresses: () => ["127.0.0.2"],
      signal: controller.signal,
    },
  );
  try {
    const connectResponse = await requestAndRead(
      "127.0.0.2",
      3128,
      "CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n",
    );
    expect(connectResponse.split("\r\n")[0]).toBe("HTTP/1.1 403 Forbidden");

    const getResponse = await requestAndRead(
      "127.0.0.2",
      3128,
      "GET http://example.org/ HTTP/1.1\r\nHost: example.org\r\n\r\n",
    );
    expect(getResponse.split("\r\n")[0]).toBe("HTTP/1.1 403 Forbidden");
  } finally {
    controller.abort();
    expect(await done).toBe(0);
  }
});

test("an unknown word ends the program with 2", async () => {
  const root = resolve(import.meta.dir, "../../..");
  const child = Bun.spawn(["bun", "src/container/main.ts", "nothing"], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [exitCode, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  expect(exitCode).toBe(2);
  expect(stderr.trim()).toBe("manamurl: unknown command");
});
