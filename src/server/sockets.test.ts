import { afterEach, expect, test } from "bun:test";
import { connect } from "node:net";
import { z } from "zod";
import { defineMethod } from "../shared/api/method";
import { parseSecret } from "../shared/secret";
import { RecordingTarget } from "../testing/recording-target";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { type RunningServer, startServer } from "./server";
import type { ServerSocket, SocketRoute, SocketRoutes } from "./sockets";
import type { TokenState } from "./token";

const TOKEN_TEXT = "socket-test-token";
const METHOD_NAME = "test.sockets";

defineMethod({
  name: METHOD_NAME,
  class: "read",
  params: z.object({}),
  result: z.unknown(),
  what: "The socket test method failed.",
});

const silentLogger = {
  log: () => undefined,
  setLevel: () => undefined,
};

const servers: RunningServer[] = [];
const clients: WebSocket[] = [];

afterEach(async () => {
  for (const client of clients.splice(0)) {
    if (client.readyState === WebSocket.OPEN || client.readyState === WebSocket.CONNECTING) {
      client.close();
    }
  }
  for (const server of servers.splice(0)) {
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

async function launch(input: {
  sockets: SocketRoutes;
  token?: TokenState;
  target?: RecordingTarget;
}): Promise<RunningServer> {
  const started = await startServer({
    port: 0,
    clock: new TestClock(0),
    ids: new SequenceIdSource(),
    logger: silentLogger,
    token: input.token ?? readyToken(),
    target: input.target ?? new RecordingTarget(),
    sockets: input.sockets,
  });
  if (started.kind !== "success") {
    throw new Error(`The test server did not start: ${started.message}`);
  }
  servers.push(started.value);
  return started.value;
}

function echoRoute(counters?: { opened: number }): SocketRoute {
  return {
    open() {
      if (counters !== undefined) {
        counters.opened += 1;
      }
    },
    message(socket, data) {
      if (typeof data === "string" && data === "throw") {
        throw new Error("The test route failed.");
      }
      socket.send(data);
    },
    close() {},
  };
}

type HandshakeInput = {
  path?: string;
  host?: string;
  origin?: string;
  protocols?: string | null;
};

type HandshakeAnswer = {
  status: number;
  headerText: string;
  raw: Buffer;
};

function rawHandshake(port: number, input: HandshakeInput = {}): Promise<HandshakeAnswer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let settled = false;
    const socket = connect({ host: "127.0.0.1", port }, () => {
      const lines = [
        `GET ${input.path ?? "/ws/echo"} HTTP/1.1`,
        `Host: ${input.host ?? `127.0.0.1:${port}`}`,
        "Upgrade: websocket",
        "Connection: Upgrade",
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
        "Sec-WebSocket-Version: 13",
      ];
      if (input.origin !== undefined) {
        lines.push(`Origin: ${input.origin}`);
      }
      const protocols = input.protocols === undefined ? `manamurl, ${TOKEN_TEXT}` : input.protocols;
      if (protocols !== null) {
        lines.push(`Sec-WebSocket-Protocol: ${protocols}`);
      }
      socket.write(`${lines.join("\r\n")}\r\n\r\n`);
    });
    const finish = (force: boolean) => {
      if (settled) {
        return;
      }
      const raw = Buffer.concat(chunks);
      const text = raw.toString("latin1");
      const headerEnd = text.indexOf("\r\n\r\n");
      if (headerEnd < 0 && !force) {
        return;
      }
      settled = true;
      const headerText = headerEnd < 0 ? text : text.slice(0, headerEnd);
      const statusLine = headerText.split("\r\n", 1)[0] ?? "";
      const status = Number(statusLine.split(" ")[1]);
      socket.destroy();
      resolve({ status, headerText, raw });
    };
    socket.on("data", (chunk) => {
      chunks.push(Buffer.from(chunk));
      finish(false);
    });
    socket.on("end", () => {
      if (chunks.length > 0) {
        finish(true);
      } else if (!settled) {
        settled = true;
        reject(new Error("The socket ended before an answer."));
      }
    });
    socket.on("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
  });
}

function headerValue(headerText: string, name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const line of headerText.split("\r\n").slice(1)) {
    const colon = line.indexOf(":");
    if (colon < 0) {
      continue;
    }
    if (line.slice(0, colon).trim().toLowerCase() === wanted) {
      return line.slice(colon + 1).trim();
    }
  }
  return undefined;
}

function connectSocket(url: string, protocols: string[]): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, protocols);
    clients.push(socket);
    socket.addEventListener("open", () => resolve(socket), { once: true });
    socket.addEventListener("error", () => reject(new Error("The WebSocket did not open.")), {
      once: true,
    });
  });
}

function nextMessage(socket: WebSocket): Promise<string | Uint8Array> {
  return new Promise((resolve, reject) => {
    socket.addEventListener(
      "message",
      (event) => {
        if (typeof event.data === "string") {
          resolve(event.data);
          return;
        }
        if (event.data instanceof Uint8Array) {
          resolve(event.data);
          return;
        }
        if (event.data instanceof ArrayBuffer) {
          resolve(new Uint8Array(event.data));
          return;
        }
        reject(new Error("The WebSocket gave an unexpected message."));
      },
      { once: true },
    );
    socket.addEventListener("error", () => reject(new Error("The WebSocket failed.")), {
      once: true,
    });
  });
}

test("CMP-13: only the correct token opens a WebSocket", async () => {
  const sockets: SocketRoutes = new Map([["/ws/echo", echoRoute()]]);
  const server = await launch({ sockets });
  const url = `ws://127.0.0.1:${server.port}/ws/echo`;

  const good = await connectSocket(url, ["manamurl", TOKEN_TEXT]);
  const received = nextMessage(good);
  good.send("abc");
  expect(await received).toBe("abc");

  const wrongToken = await rawHandshake(server.port, {
    protocols: "manamurl, not-the-token",
  });
  expect(wrongToken.status).toBe(401);

  const onlyName = await rawHandshake(server.port, { protocols: "manamurl" });
  expect(onlyName.status).toBe(401);

  const emptySecond = await rawHandshake(server.port, { protocols: "manamurl, " });
  expect(emptySecond.status).toBe(401);

  const closedServer = await launch({
    sockets,
    token: { kind: "closed", cause: "No token." },
  });
  const closed = await rawHandshake(closedServer.port);
  expect(closed.status).toBe(401);

  const unknown = await rawHandshake(server.port, { path: "/ws/unknown" });
  expect(unknown.status).toBe(404);
});

test("API-5: the server selects only manamurl", async () => {
  const sockets: SocketRoutes = new Map([["/ws/echo", echoRoute()]]);
  const server = await launch({ sockets });
  const answer = await rawHandshake(server.port);
  expect(answer.status).toBe(101);
  expect(headerValue(answer.headerText, "Sec-WebSocket-Protocol")).toBe("manamurl");
  expect(answer.raw.includes(Buffer.from(TOKEN_TEXT))).toBe(false);
});

test("API-6: a WebSocket with a foreign origin gives 403", async () => {
  const counters = { opened: 0 };
  const sockets: SocketRoutes = new Map([["/ws/echo", echoRoute(counters)]]);
  const server = await launch({ sockets });

  const foreignHost = await rawHandshake(server.port, { host: "evil.example" });
  expect(foreignHost.status).toBe(403);

  const foreignOrigin = await rawHandshake(server.port, { origin: "http://evil.example" });
  expect(foreignOrigin.status).toBe(403);

  expect(counters.opened).toBe(0);
});

test("CMP-38: an error in one WebSocket does not close the others", async () => {
  const openedSockets: ServerSocket[] = [];
  const messageSockets: ServerSocket[] = [];
  const closeSockets: ServerSocket[] = [];
  let resolveTwoClosed: () => void = () => undefined;
  const twoClosed = new Promise<void>((resolve) => {
    resolveTwoClosed = resolve;
  });
  const route: SocketRoute = {
    open(socket) {
      openedSockets.push(socket);
    },
    message(socket, data) {
      messageSockets.push(socket);
      if (typeof data === "string" && data === "throw") {
        throw new Error("The test route failed.");
      }
      socket.send(data);
    },
    close(socket) {
      closeSockets.push(socket);
      if (closeSockets.length === 2) {
        resolveTwoClosed();
      }
    },
  };
  const sockets: SocketRoutes = new Map([["/ws/echo", route]]);
  const target = new RecordingTarget();
  const server = await launch({ sockets, target });
  const url = `ws://127.0.0.1:${server.port}/ws/echo`;

  const first = await connectSocket(url, ["manamurl", TOKEN_TEXT]);
  const second = await connectSocket(url, ["manamurl", TOKEN_TEXT]);
  const firstClosed = new Promise<{ code: number; reason: string }>((resolve) => {
    first.addEventListener(
      "close",
      (event) => {
        resolve({ code: event.code, reason: event.reason });
      },
      { once: true },
    );
  });
  const secondClosed = new Promise<void>((resolve) => {
    second.addEventListener("close", () => resolve(), { once: true });
  });

  first.send("throw");
  const closeEvent = await firstClosed;
  expect(closeEvent.code).toBe(1011);

  const received = nextMessage(second);
  second.send("abc");
  expect(await received).toBe("abc");

  const response = await fetch(`${server.url}/api/${METHOD_NAME}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN_TEXT}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  expect(response.status).toBe(200);

  second.close();
  await secondClosed;
  await twoClosed;

  expect(openedSockets).toHaveLength(2);
  expect(messageSockets).toHaveLength(2);
  expect(closeSockets).toHaveLength(2);
  expect(openedSockets[1]).not.toBe(openedSockets[0]);
  expect(messageSockets[0]).toBe(openedSockets[0]);
  expect(messageSockets[1]).toBe(openedSockets[1]);
  expect(closeSockets[0]).toBe(openedSockets[0]);
  expect(closeSockets[1]).toBe(openedSockets[1]);
});
