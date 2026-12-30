import { expect, test } from "bun:test";
import { connect, createServer, type Socket } from "node:net";
import type { GateRules } from "../../shared/gate-rules";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { TestClock } from "../../testing/test-clock";
import { type GateLogLine, startProxy } from "./proxy";

type ProxyDeps = Parameters<typeof startProxy>[0];

async function startTestProxy(deps: ProxyDeps): Promise<{ port: number; close(): Promise<void> }> {
  const server = startProxy(deps);
  const result = await server.listen("127.0.0.1", 0);
  if (result.kind !== "success") {
    throw new Error("the test proxy did not listen");
  }
  return { port: result.value.port, close: () => server.close() };
}

function requestUntilEnd(port: number, request: string): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    const socket = connect({ host: "127.0.0.1", port });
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

function openTunnelClient(port: number) {
  const socket = connect({ host: "127.0.0.1", port });
  let received = "";
  let failed: Error | undefined;
  const waiters: Array<{
    text: string;
    resolve: () => void;
    reject: (error: Error) => void;
  }> = [];

  socket.setEncoding("utf8");
  socket.on("data", (chunk: string) => {
    received += chunk;
    for (const waiter of [...waiters]) {
      if (received.includes(waiter.text)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve();
      }
    }
  });
  socket.once("error", (error) => {
    failed = error;
    for (const waiter of waiters.splice(0)) {
      waiter.reject(error);
    }
  });
  socket.once("end", () => {
    const error = new Error("the proxy closed the connection");
    failed = error;
    for (const waiter of waiters.splice(0)) {
      waiter.reject(error);
    }
  });

  const waitFor = (text: string): Promise<void> => {
    if (received.includes(text)) {
      return Promise.resolve();
    }
    if (failed !== undefined) {
      return Promise.reject(failed);
    }
    return new Promise((resolvePromise, rejectPromise) => {
      waiters.push({ text, resolve: resolvePromise, reject: rejectPromise });
    });
  };

  return { socket, waitFor, received: () => received };
}

function firstLine(response: string): string {
  return response.split("\r\n")[0] ?? "";
}

test("EGR-21: a refused destination causes no name resolution", async () => {
  let resolveCalls = 0;
  const rules: GateRules = { mode: "allowlist", allow: ["example.org"] };
  const proxy = await startTestProxy({
    rules,
    resolve: async () => {
      resolveCalls += 1;
      return await success(["10.0.0.1"]);
    },
    connect: async () => failure("connect_failed", "not connected"),
    log: () => {},
    clock: new TestClock(0),
  });
  try {
    const other = await requestUntilEnd(
      proxy.port,
      "CONNECT other.org:443 HTTP/1.1\r\nHost: other.org:443\r\n\r\n",
    );
    expect(firstLine(other)).toBe("HTTP/1.1 403 Forbidden");
    expect(resolveCalls).toBe(0);

    const wrongPort = await requestUntilEnd(
      proxy.port,
      "CONNECT example.org:25 HTTP/1.1\r\nHost: example.org:25\r\n\r\n",
    );
    expect(firstLine(wrongPort)).toBe("HTTP/1.1 403 Forbidden");
    expect(resolveCalls).toBe(0);

    const permitted = await requestUntilEnd(
      proxy.port,
      "CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n",
    );
    expect(firstLine(permitted)).toBe("HTTP/1.1 403 Forbidden");
    expect(resolveCalls).toBe(1);
  } finally {
    await proxy.close();
  }
});

test("EGR-22 EGR-24: one lookup, and the connection goes to the first public address", async () => {
  let resolveCalls = 0;
  const destinationSockets = new Set<Socket>();
  const destinationServer = createServer((socket) => {
    destinationSockets.add(socket);
    socket.once("close", () => destinationSockets.delete(socket));
    socket.write("from-destination");
    socket.on("data", (chunk) => socket.write(chunk));
  });
  await new Promise<void>((resolvePromise) => {
    destinationServer.listen(0, "127.0.0.1", () => resolvePromise());
  });
  const destinationAddress = destinationServer.address();
  const destinationPort =
    typeof destinationAddress === "object" && destinationAddress !== null
      ? destinationAddress.port
      : 0;

  const connectCalls: Array<[string, number]> = [];
  const proxy = await startTestProxy({
    rules: { mode: "public" },
    resolve: async () => {
      resolveCalls += 1;
      if (resolveCalls === 1) {
        return success(["10.0.0.1", "11.0.0.1", "11.0.0.2"]);
      }
      return success(["10.0.0.1"]);
    },
    connect: (address: string, port: number) => {
      connectCalls.push([address, port]);
      return new Promise<Outcome<Socket>>((resolvePromise) => {
        const socket = connect({ host: "127.0.0.1", port: destinationPort });
        socket.once("connect", () => resolvePromise(success(socket)));
        socket.once("error", (error) => {
          socket.destroy();
          resolvePromise(failure("connect_failed", String(error)));
        });
      });
    },
    log: () => {},
    clock: new TestClock(0),
  });

  try {
    const client = openTunnelClient(proxy.port);
    try {
      const gotResponse = client.waitFor("HTTP/1.1 200 Connection Established\r\n\r\n");
      const gotBytes = client.waitFor("from-destination");
      client.socket.write("CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n");
      await gotResponse;
      await gotBytes;
      expect(firstLine(client.received())).toBe("HTTP/1.1 200 Connection Established");
      expect(client.received()).toContain("from-destination");

      const gotEcho = client.waitFor("client-bytes");
      client.socket.write("client-bytes");
      await gotEcho;
      expect(client.received()).toContain("client-bytes");
      expect(resolveCalls).toBe(1);
      expect(connectCalls).toEqual([["11.0.0.1", 443]]);
    } finally {
      client.socket.destroy();
    }
  } finally {
    await proxy.close();
    for (const socket of destinationSockets) {
      socket.destroy();
    }
    await new Promise<void>((resolvePromise) => {
      destinationServer.close(() => resolvePromise());
    });
  }
});

test("EGR-23: a numeric destination needs no lookup", async () => {
  let resolveCalls = 0;
  const connectCalls: Array<[string, number]> = [];
  const proxy = await startTestProxy({
    rules: { mode: "public" },
    resolve: async () => {
      resolveCalls += 1;
      return success(["10.0.0.1"]);
    },
    connect: async (address: string, port: number) => {
      connectCalls.push([address, port]);
      return failure("connect_failed", "not connected");
    },
    log: () => {},
    clock: new TestClock(0),
  });
  try {
    const loopback = await requestUntilEnd(
      proxy.port,
      "CONNECT 127.0.0.1:80 HTTP/1.1\r\nHost: 127.0.0.1:80\r\n\r\n",
    );
    expect(firstLine(loopback)).toBe("HTTP/1.1 403 Forbidden");

    const loopback6 = await requestUntilEnd(
      proxy.port,
      "CONNECT [::1]:443 HTTP/1.1\r\nHost: [::1]:443\r\n\r\n",
    );
    expect(firstLine(loopback6)).toBe("HTTP/1.1 403 Forbidden");
    expect(resolveCalls).toBe(0);

    const publicAddress = await requestUntilEnd(
      proxy.port,
      "CONNECT 11.0.0.1:80 HTTP/1.1\r\nHost: 11.0.0.1:80\r\n\r\n",
    );
    expect(firstLine(publicAddress)).toBe("HTTP/1.1 502 Bad Gateway");
    expect(connectCalls).toEqual([["11.0.0.1", 80]]);
    expect(resolveCalls).toBe(0);
  } finally {
    await proxy.close();
  }
});

test("EGR-25: a name with only private addresses is refused", async () => {
  const clock = new TestClock(0);
  const connectCalls: Array<[string, number]> = [];
  let resolveResult: Outcome<string[]> = success([]);
  let markConnectCalled: () => void = () => {};
  const connectCalled = new Promise<void>((resolvePromise) => {
    markConnectCalled = resolvePromise;
  });
  const proxy = await startTestProxy({
    rules: { mode: "public" },
    resolve: async () => resolveResult,
    connect: (address: string, port: number) => {
      connectCalls.push([address, port]);
      markConnectCalled();
      return new Promise<Outcome<Socket>>(() => {});
    },
    log: () => {},
    clock,
  });
  try {
    resolveResult = success(["10.0.0.1", "fd00::1"]);
    const privateOnly = await requestUntilEnd(
      proxy.port,
      "CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n",
    );
    expect(firstLine(privateOnly)).toBe("HTTP/1.1 403 Forbidden");

    resolveResult = success([]);
    const empty = await requestUntilEnd(
      proxy.port,
      "CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n",
    );
    expect(firstLine(empty)).toBe("HTTP/1.1 403 Forbidden");
    expect(connectCalls).toEqual([]);

    resolveResult = failure("lookup_failed", "the name could not be resolved");
    const failedLookup = await requestUntilEnd(
      proxy.port,
      "CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n",
    );
    expect(firstLine(failedLookup)).toBe("HTTP/1.1 502 Bad Gateway");

    resolveResult = unknown("bad_answer", "the name could not be resolved");
    const unknownResult = await requestUntilEnd(
      proxy.port,
      "CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n",
    );
    expect(firstLine(unknownResult)).toBe("HTTP/1.1 502 Bad Gateway");
    expect(connectCalls).toEqual([]);

    resolveResult = success(["11.0.0.1"]);
    const pendingResponse = requestUntilEnd(
      proxy.port,
      "CONNECT example.org:443 HTTP/1.1\r\nHost: example.org:443\r\n\r\n",
    );
    await connectCalled;
    clock.advance(10000);
    const timedOut = await pendingResponse;
    expect(firstLine(timedOut)).toBe("HTTP/1.1 502 Bad Gateway");
    expect(connectCalls).toEqual([["11.0.0.1", 443]]);
  } finally {
    await proxy.close();
  }
});

test("EGR-26: each refusal is in the log", async () => {
  const clock = new TestClock(100);
  const logs: GateLogLine[] = [];
  const allowlist = await startTestProxy({
    rules: { mode: "allowlist", allow: ["example.org"] },
    resolve: async () => success(["11.0.0.1"]),
    connect: async () => failure("connect_failed", "not connected"),
    log: (line) => logs.push(line),
    clock,
  });
  try {
    const refused = await requestUntilEnd(
      allowlist.port,
      "CONNECT other.org:443 HTTP/1.1\r\nHost: other.org:443\r\n\r\n",
    );
    expect(firstLine(refused)).toBe("HTTP/1.1 403 Forbidden");
    expect(logs).toEqual([{ time: 100, destination: "other.org:443", reason: "no_rule" }]);
  } finally {
    await allowlist.close();
  }

  const publicLogs: GateLogLine[] = [];
  const publicProxy = await startTestProxy({
    rules: { mode: "public" },
    resolve: async () => success([]),
    connect: async () => failure("connect_failed", "not connected"),
    log: (line) => publicLogs.push(line),
    clock,
  });
  try {
    const portRefusal = await requestUntilEnd(
      publicProxy.port,
      "CONNECT example.org:25 HTTP/1.1\r\nHost: example.org:25\r\n\r\n",
    );
    expect(firstLine(portRefusal)).toBe("HTTP/1.1 403 Forbidden");

    const privateRefusal = await requestUntilEnd(
      publicProxy.port,
      "CONNECT 127.0.0.1:80 HTTP/1.1\r\nHost: 127.0.0.1:80\r\n\r\n",
    );
    expect(firstLine(privateRefusal)).toBe("HTTP/1.1 403 Forbidden");

    const controlRefusal = await requestUntilEnd(
      publicProxy.port,
      "CONNECT a\u001bb:443 HTTP/1.1\r\nHost: a:443\r\n\r\n",
    );
    expect(firstLine(controlRefusal)).toBe("HTTP/1.1 403 Forbidden");
    expect(publicLogs).toEqual([
      { time: 100, destination: "example.org:25", reason: "port" },
      { time: 100, destination: "127.0.0.1:80", reason: "private" },
      { time: 100, destination: "ab:443", reason: "private" },
    ]);
  } finally {
    await publicProxy.close();
  }
});

test("EGR-33 EGR-34 EGR-35: the three targets of the specification get 400", async () => {
  let resolveCalls = 0;
  let connectCalls = 0;
  const proxy = await startTestProxy({
    rules: { mode: "public" },
    resolve: async () => {
      resolveCalls += 1;
      return success(["11.0.0.1"]);
    },
    connect: async () => {
      connectCalls += 1;
      return failure("connect_failed", "not connected");
    },
    log: () => {},
    clock: new TestClock(0),
  });
  try {
    const requests = [
      "GET /page HTTP/1.1\r\nHost: example.org\r\n\r\n",
      "GET https://example.org/page HTTP/1.1\r\nHost: example.org\r\n\r\n",
      "CONNECT example.org HTTP/1.1\r\nHost: example.org\r\n\r\n",
    ];
    for (const request of requests) {
      const response = await requestUntilEnd(proxy.port, request);
      expect(firstLine(response)).toBe("HTTP/1.1 400 Bad Request");
    }
    expect(resolveCalls).toBe(0);
    expect(connectCalls).toBe(0);
  } finally {
    await proxy.close();
  }
});
