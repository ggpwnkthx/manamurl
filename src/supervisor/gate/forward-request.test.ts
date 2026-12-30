import { expect, test } from "bun:test";
import { connect, createServer, type Server, type Socket } from "node:net";
import { type Outcome, success, unknown } from "../../shared/outcome";
import { TestClock } from "../../testing/test-clock";
import { type ProxyServer, startProxy } from "./proxy";

function listen(server: Server): Promise<number> {
  return new Promise((resolveListen) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolveListen(typeof address === "object" && address !== null ? address.port : 0);
    });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolveClose) => {
    server.close(() => resolveClose());
  });
}

async function listenProxy(proxy: ProxyServer): Promise<number> {
  const result = await proxy.listen("127.0.0.1", 0);
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value.port;
}

function connectLocal(port: number): Promise<Outcome<Socket>> {
  return new Promise((resolveConnect) => {
    const socket = connect({ host: "127.0.0.1", port });
    socket.once("connect", () => resolveConnect(success(socket)));
    socket.once("error", () => {
      socket.destroy();
      resolveConnect(unknown("connection_lost", "the test server could not be reached"));
    });
  });
}

function exchange(port: number, request: string): Promise<string> {
  return new Promise((resolveExchange, rejectExchange) => {
    const socket = connect({ host: "127.0.0.1", port });
    let received = "";
    socket.setEncoding("utf8");
    socket.once("connect", () => {
      socket.write(request);
    });
    socket.on("data", (chunk: string) => {
      received += chunk;
    });
    socket.once("end", () => {
      socket.destroy();
      resolveExchange(received);
    });
    socket.once("error", (error) => {
      socket.destroy();
      rejectExchange(error);
    });
  });
}

test("EGR-38 EGR-39 EGR-40: the destination gets the safe headers", async () => {
  const clock = new TestClock(0);
  let recorded = "";
  const server = createServer((socket) => {
    socket.on("data", (chunk: Buffer) => {
      recorded += chunk.toString("utf8");
      if (recorded.includes("\r\n\r\n")) {
        socket.end("HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n");
      }
    });
  });
  const serverPort = await listen(server);
  const proxy = startProxy({
    rules: { mode: "public" },
    resolve: async () => success(["93.184.216.34"]),
    connect: async () => await connectLocal(serverPort),
    log: () => {},
    clock,
  });
  try {
    const proxyPort = await listenProxy(proxy);
    const response = await exchange(
      proxyPort,
      [
        "GET http://example.org/page HTTP/1.1",
        "Host: evil.test",
        "Proxy-Authorization: Basic eA==",
        "Connection: keep-alive, X-A",
        "X-A: 1",
        "",
        "",
      ].join("\r\n"),
    );
    expect(response.split("\r\n")[0]).toBe("HTTP/1.1 200 OK");

    const lines = recorded.split("\r\n");
    expect(lines[0]).toBe("GET /page HTTP/1.1");
    const hostLines = lines.filter((line) => line.toLowerCase().startsWith("host:"));
    expect(hostLines).toEqual(["Host: example.org"]);
    const connectionLines = lines.filter((line) => line.toLowerCase().startsWith("connection:"));
    expect(connectionLines).toEqual(["Connection: close"]);
    expect(recorded.toLowerCase()).not.toContain("proxy-authorization");
    expect(lines.some((line) => line.toLowerCase().startsWith("x-a:"))).toBe(false);
  } finally {
    await proxy.close();
    await closeServer(server);
  }
});

test("EGR-38: a second request on one connection does not reach the first destination", async () => {
  const clock = new TestClock(0);
  let recorded = "";
  let responded = false;
  const server = createServer((socket) => {
    socket.on("data", (chunk: Buffer) => {
      recorded += chunk.toString("utf8");
      const separator = recorded.indexOf("\r\n\r\n");
      if (separator === -1 || responded) {
        return;
      }
      const body = recorded.slice(separator + 4);
      if (body.length >= 2) {
        responded = true;
        socket.end("HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n");
      }
    });
  });
  const serverPort = await listen(server);
  let connectCalls = 0;
  const proxy = startProxy({
    rules: { mode: "public" },
    resolve: async () => success(["93.184.216.34"]),
    connect: async () => {
      connectCalls += 1;
      return await connectLocal(serverPort);
    },
    log: () => {},
    clock,
  });
  try {
    const proxyPort = await listenProxy(proxy);
    const response = await exchange(
      proxyPort,
      [
        "POST http://a.test/ HTTP/1.1",
        "Host: a.test",
        "Content-Length: 2",
        "",
        "ok",
        "GET http://b.test/ HTTP/1.1",
        "Host: b.test",
        "",
        "",
      ].join("\r\n"),
    );
    expect(response.split("\r\n")[0]).toBe("HTTP/1.1 200 OK");

    expect(connectCalls).toBe(1);
    expect(recorded).not.toContain("b.test");
    const separator = recorded.indexOf("\r\n\r\n");
    expect(separator).not.toBe(-1);
    expect(recorded.slice(0, separator).split("\r\n")[0]).toBe("POST / HTTP/1.1");
    expect(recorded.slice(separator + 4)).toBe("ok");
  } finally {
    await proxy.close();
    await closeServer(server);
  }
});

test("EGR-38: a request with two body lengths is refused", async () => {
  const clock = new TestClock(0);
  let connectCalls = 0;
  const proxy = startProxy({
    rules: { mode: "public" },
    resolve: async () => success(["93.184.216.34"]),
    connect: async () => {
      connectCalls += 1;
      return unknown("connection_lost", "the test must not connect");
    },
    log: () => {},
    clock,
  });
  try {
    const proxyPort = await listenProxy(proxy);
    const requests = [
      [
        "POST http://a.test/ HTTP/1.1",
        "Host: a.test",
        "Content-Length: 2",
        "Transfer-Encoding: chunked",
        "",
        "ok",
      ].join("\r\n"),
      [
        "POST http://a.test/ HTTP/1.1",
        "Host: a.test",
        "Content-Length: 2",
        "Content-Length: 3",
        "",
        "ok",
      ].join("\r\n"),
    ];
    for (const request of requests) {
      const response = await exchange(proxyPort, request);
      expect(response.split("\r\n")[0]).toBe("HTTP/1.1 400 Bad Request");
    }
    expect(connectCalls).toBe(0);
  } finally {
    await proxy.close();
  }
});
