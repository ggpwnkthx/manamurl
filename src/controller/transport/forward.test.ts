import { expect, test } from "bun:test";
import { createServer, type Server } from "node:net";
import {
  type ForwardChannel,
  type ForwardSocket,
  ForwardTable,
} from "../../shared/forward-channel";
import type { Frame } from "../../shared/link/frames";
import { failure, success } from "../../shared/outcome";
import { realEnvironment } from "../../testing/isolation";
import { makeLinkPair } from "../../testing/link-pair";
import { TestClock } from "../../testing/test-clock";
import { defaultScript, startTestSupervisor } from "../../testing/test-supervisor";
import { type DeviceOpener, handleDeviceOpen, openForward } from "./forward";
import { openHostStream } from "./host-command";
import { WorkspaceLink } from "./workspace-link";

const encoder = new TextEncoder();

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => {
      reject(error);
    };
    server.once("error", onError);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", onError);
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("the test server has no port"));
        return;
      }
      resolve(address.port);
    });
  });
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close(() => resolve());
  });
}

function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  let length = 0;
  for (const chunk of chunks) {
    length += chunk.byteLength;
  }
  const joined = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return joined;
}

type ClientSocket = {
  readonly socket: ForwardSocket;
  readonly bytes: () => Uint8Array;
  readonly endCalls: () => number;
  readonly resetCalls: () => number;
  readonly ended: Promise<void>;
  readonly wasReset: Promise<void>;
};

function makeClientSocket(): ClientSocket {
  const chunks: Uint8Array[] = [];
  let endCalls = 0;
  let resetCalls = 0;
  let resolveEnd: (() => void) | undefined;
  let resolveReset: (() => void) | undefined;
  const ended = new Promise<void>((resolve) => {
    resolveEnd = resolve;
  });
  const wasReset = new Promise<void>((resolve) => {
    resolveReset = resolve;
  });
  const socket: ForwardSocket = {
    write(data: Uint8Array): boolean {
      chunks.push(data.slice());
      return true;
    },
    end(): void {
      endCalls += 1;
      resolveEnd?.();
    },
    reset(): void {
      resetCalls += 1;
      resolveReset?.();
    },
    pause(): void {},
    resume(): void {},
  };
  return {
    socket,
    bytes: () => concatBytes(chunks),
    endCalls: () => endCalls,
    resetCalls: () => resetCalls,
    ended,
    wasReset,
  };
}

test("TRN-44: the client gets the full answer after it ended its direction", async () => {
  const answer = new Uint8Array(100000);
  for (let index = 0; index < answer.length; index++) {
    answer[index] = index % 251;
  }
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    socket.on("data", () => {});
    socket.on("end", () => {
      socket.end(Buffer.from(answer));
    });
  });
  const port = await listen(server);
  const pair = await makeLinkPair({ cutAt: 7 });
  const client = makeClientSocket();
  try {
    const opened = await openForward(pair.link, port, client.socket);
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    opened.value.fromSocket(encoder.encode("request"));
    opened.value.socketEnded();
    await client.ended;
    expect(client.endCalls()).toBe(1);
    expect(client.bytes()).toHaveLength(100000);
    expect(client.bytes()).toEqual(answer);
  } finally {
    await pair.stop();
    await closeServer(server);
  }
});

test("TRN-45: a reset at the server resets the socket of the client", async () => {
  const sent = new Uint8Array(1000);
  for (let index = 0; index < sent.length; index++) {
    sent[index] = index % 251;
  }
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    socket.write(Buffer.from(sent), () => {
      socket.resetAndDestroy();
    });
  });
  const port = await listen(server);
  const pair = await makeLinkPair();
  const client = makeClientSocket();
  try {
    const opened = await openForward(pair.link, port, client.socket);
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    await client.wasReset;
    expect(client.bytes()).toHaveLength(1000);
    expect(client.bytes()).toEqual(sent);
    expect(client.resetCalls()).toBe(1);
    expect(client.endCalls()).toBe(0);
  } finally {
    await pair.stop();
    await closeServer(server);
  }
});

test("TRN-44: a refused and an unanswered tcp.open are different", async () => {
  const closedServer = createServer();
  const closedPort = await listen(closedServer);
  await closeServer(closedServer);
  const pair = await makeLinkPair();
  try {
    const refused = await openForward(pair.link, closedPort, makeClientSocket().socket);
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("refused");
    }
  } finally {
    await pair.stop();
  }

  const clock = new TestClock(0);
  const supervisor = await startTestSupervisor(
    defaultScript({ answers: { "tcp.open": [{ silent: true }] } }),
  );
  let resolveOpen: (() => void) | undefined;
  const opened = new Promise<void>((resolve) => {
    resolveOpen = resolve;
  });
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv),
    clock,
    onStatus(status) {
      if (status.state === "open") {
        resolveOpen?.();
      }
    },
  });
  try {
    link.start();
    await opened;
    const pending = openForward(link, 80, makeClientSocket().socket);
    await Promise.resolve();
    clock.advance(15000);
    const result = await pending;
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("timeout");
    }
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("TRN-43: a reverse channel below the range or in use is refused", async () => {
  const sent: Frame[] = [];
  const received: Uint8Array[] = [];
  const table = new ForwardTable((frame) => {
    sent.push(frame);
  });
  let openedChannel: ForwardChannel | undefined;
  const originalOpen = table.open.bind(table);
  table.open = (channel: number, socket: ForwardSocket): ForwardChannel => {
    const current = originalOpen(channel, socket);
    openedChannel = current;
    return current;
  };
  let openerCalls = 0;
  const socket: ForwardSocket = {
    write(data: Uint8Array): boolean {
      received.push(data.slice());
      openedChannel?.fromSocket(data);
      return true;
    },
    end(): void {},
    reset(): void {},
    pause(): void {},
    resume(): void {},
  };
  const opener: DeviceOpener = async () => {
    openerCalls += 1;
    return success(socket);
  };

  try {
    const bad = await handleDeviceOpen(table, opener, { channel: 5, port: 9000 });
    expect(bad.kind).toBe("failure");
    if (bad.kind === "failure") {
      expect(bad.reason).toBe("bad_parameters");
    }
    expect(openerCalls).toBe(0);

    const first = await handleDeviceOpen(table, opener, { channel: 2147483648, port: 9000 });
    expect(first).toEqual({ kind: "success", value: { channel: 2147483648 } });
    table.receive({ kind: 3, channel: 2147483648, payload: encoder.encode("abc") });
    expect(concatBytes(received)).toEqual(encoder.encode("abc"));
    expect(sent.at(-1)).toEqual({
      kind: 3,
      channel: 2147483648,
      payload: encoder.encode("abc"),
    });

    const second = await handleDeviceOpen(table, opener, { channel: 2147483648, port: 9000 });
    expect(second.kind).toBe("failure");
    if (second.kind === "failure") {
      expect(second.message).toBe("The channel is in use.");
    }
    table.receive({ kind: 3, channel: 2147483648, payload: encoder.encode("def") });
    expect(sent.at(-1)).toEqual({
      kind: 3,
      channel: 2147483648,
      payload: encoder.encode("def"),
    });
  } finally {
    table.closeAll();
  }
});

test("TRN-43: a reverse channel is free after its connection closed", async () => {
  const table = new ForwardTable(() => {});
  let openedChannel: ForwardChannel | undefined;
  const originalOpen = table.open.bind(table);
  table.open = (channel: number, socket: ForwardSocket): ForwardChannel => {
    const current = originalOpen(channel, socket);
    openedChannel = current;
    return current;
  };
  const socket: ForwardSocket = {
    write(_data: Uint8Array): boolean {
      return true;
    },
    end(): void {},
    reset(): void {},
    pause(): void {},
    resume(): void {},
  };
  const opener: DeviceOpener = async () => success(socket);
  try {
    const first = await handleDeviceOpen(table, opener, { channel: 2147483648, port: 9000 });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") {
      return;
    }
    expect(openedChannel).toBeDefined();
    table.receive({ kind: 4, channel: 2147483648, payload: new Uint8Array() });
    openedChannel?.socketEnded();
    expect(openedChannel?.isClosed()).toBe(true);
    const second = await handleDeviceOpen(table, opener, { channel: 2147483648, port: 9000 });
    expect(second.kind).toBe("success");
  } finally {
    table.closeAll();
  }
});

test("TRN-47: a download that nobody reads does not stop a second connection", async () => {
  const bigSockets = new Set<import("node:net").Socket>();
  const bigServer = createServer((socket) => {
    bigSockets.add(socket);
    socket.on("error", () => {});
    const chunk = new Uint8Array(65536);
    let written = 0;
    const pump = (): void => {
      while (written < 50 * 1024 * 1024) {
        written += chunk.length;
        if (!socket.write(chunk)) {
          socket.once("drain", pump);
          return;
        }
      }
    };
    pump();
  });
  const bigPort = await listen(bigServer);
  const pair = await makeLinkPair();
  let resolveFirstWrite: (() => void) | undefined;
  const firstWrite = new Promise<void>((resolve) => {
    resolveFirstWrite = resolve;
  });
  const firstSocket: ForwardSocket = {
    write(_data: Uint8Array): boolean {
      resolveFirstWrite?.();
      return false;
    },
    onDrain(_run: () => void): void {},
    end(): void {},
    reset(): void {},
    pause(): void {},
    resume(): void {},
  };
  const secondSockets = new Set<import("node:net").Socket>();
  const requestBytes = new Uint8Array(1024);
  requestBytes.fill(7);
  const answerBytes = new Uint8Array(1024);
  answerBytes.fill(9);
  let resolveRequestReceived: (() => void) | undefined;
  const requestReceived = new Promise<void>((resolve) => {
    resolveRequestReceived = resolve;
  });
  const secondServer = createServer((socket) => {
    secondSockets.add(socket);
    socket.on("error", () => {});
    let received = 0;
    socket.on("data", (chunk: Buffer) => {
      received += chunk.length;
      if (received >= requestBytes.length) {
        resolveRequestReceived?.();
        socket.write(Buffer.from(answerBytes));
      }
    });
  });
  const secondPort = await listen(secondServer);
  const answerChunks: Uint8Array[] = [];
  let answerLength = 0;
  let resolveAnswer: (() => void) | undefined;
  const answerArrived = new Promise<void>((resolve) => {
    resolveAnswer = resolve;
  });
  const secondSocket: ForwardSocket = {
    write(data: Uint8Array): boolean {
      answerChunks.push(data.slice());
      answerLength += data.length;
      if (answerLength >= answerBytes.length) {
        resolveAnswer?.();
      }
      return true;
    },
    end(): void {},
    reset(): void {},
    pause(): void {},
    resume(): void {},
  };
  try {
    const first = await openForward(pair.link, bigPort, firstSocket);
    expect(first.kind).toBe("success");
    await firstWrite;
    const second = await openForward(pair.link, secondPort, secondSocket);
    expect(second.kind).toBe("success");
    if (second.kind !== "success") {
      return;
    }
    second.value.fromSocket(requestBytes);
    await Promise.all([requestReceived, answerArrived]);
    expect(concatBytes(answerChunks)).toEqual(answerBytes);
  } finally {
    for (const socket of bigSockets) {
      socket.destroy();
    }
    for (const socket of secondSockets) {
      socket.destroy();
    }
    await pair.stop();
    await closeServer(bigServer);
    await closeServer(secondServer);
  }
});

test("TRN-48: the controller breaks a connection above 4 MiB", async () => {
  const clock = new TestClock(0);
  const supervisor = await startTestSupervisor(
    defaultScript({
      supports: ["tcp.confirm"],
      answers: { "tcp.open": [{ ok: { channel: 1 } }] },
    }),
  );
  let resolveOpen: (() => void) | undefined;
  const opened = new Promise<void>((resolve) => {
    resolveOpen = resolve;
  });
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv),
    clock,
    onStatus(status) {
      if (status.state === "open") {
        resolveOpen?.();
      }
    },
  });
  let waiting = 0;
  let resetCalls = 0;
  let resolveReset: (() => void) | undefined;
  const wasReset = new Promise<void>((resolve) => {
    resolveReset = resolve;
  });
  const socket: ForwardSocket = {
    write(data: Uint8Array): boolean {
      waiting += data.length;
      return false;
    },
    waiting: () => waiting,
    onDrain(_run: () => void): void {},
    end(): void {},
    reset(): void {
      resetCalls += 1;
      waiting = 0;
      resolveReset?.();
    },
    pause(): void {},
    resume(): void {},
  };
  try {
    link.start();
    await opened;
    const forwarded = await openForward(link, 80, socket);
    expect(forwarded.kind).toBe("success");
    const payload = "x".repeat(1024 * 1024);
    for (let round = 0; round < 5; round++) {
      await supervisor.send({ frame: { kind: 3, channel: 1, payload } });
    }
    await wasReset;
    expect(resetCalls).toBe(1);
    const pong = await link.request("ping", {});
    expect(pong).toEqual({ kind: "success", value: "pong" });
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("TRN-49: a supervisor without confirmations still forwards", async () => {
  const pair = await makeLinkPair();
  const textDecoder = new TextDecoder();
  let confirmsToSupervisor = 0;
  pair.filter((frame, to) => {
    if (to === "supervisor" && frame.kind === 5) {
      confirmsToSupervisor += 1;
      return frame;
    }
    if (to !== "controller" || frame.kind !== 0) {
      return frame;
    }
    try {
      const message = JSON.parse(textDecoder.decode(frame.payload)) as {
        t?: unknown;
        r?: { supports?: unknown };
      };
      if (message.t === "res" && Array.isArray(message.r?.supports)) {
        message.r.supports = message.r.supports.filter((name: unknown) => name !== "tcp.confirm");
        return { ...frame, payload: encoder.encode(JSON.stringify(message)) };
      }
    } catch {
      return frame;
    }
    return frame;
  });
  pair.breakLink();
  pair.clock.advance(500);
  const responseSize = 200 * 1024;
  const response = new Uint8Array(responseSize);
  for (let index = 0; index < responseSize; index++) {
    response[index] = index % 251;
  }
  const sockets = new Set<import("node:net").Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    socket.on("data", () => {
      socket.write(Buffer.from(response));
    });
  });
  const port = await listen(server);
  try {
    const chunks: Uint8Array[] = [];
    let received = 0;
    let resolveReceived: (() => void) | undefined;
    const gotResponse = new Promise<void>((resolve) => {
      resolveReceived = resolve;
    });
    const socket: ForwardSocket = {
      write(data: Uint8Array): boolean {
        chunks.push(data.slice());
        received += data.length;
        if (received >= responseSize) {
          resolveReceived?.();
        }
        return true;
      },
      end(): void {},
      reset(): void {},
      pause(): void {},
      resume(): void {},
    };
    const opened = await openForward(pair.link, port, socket);
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    opened.value.fromSocket(encoder.encode("request"));
    await gotResponse;
    expect(concatBytes(chunks)).toEqual(response);
    expect(confirmsToSupervisor).toBe(0);
  } finally {
    for (const socket of sockets) {
      socket.destroy();
    }
    await pair.stop();
    await closeServer(server);
  }
});
