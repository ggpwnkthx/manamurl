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
