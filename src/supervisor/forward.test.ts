import { expect, test } from "bun:test";
import { createServer, type Server } from "node:net";
import { ForwardTable } from "../shared/forward-channel";
import type { Frame } from "../shared/link/frames";
import { tcpOpenHandler } from "./forward";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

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

test("TRN-44: the supervisor keeps a direction open after an end", async () => {
  const received: Uint8Array[] = [];
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    socket.on("data", (chunk: Buffer) => {
      received.push(new Uint8Array(chunk));
    });
    socket.on("end", () => {
      socket.end("done");
    });
  });
  const port = await listen(server);
  const frames: Frame[] = [];
  let resolveDone: (() => void) | undefined;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const table = new ForwardTable((frame) => {
    frames.push(frame);
    const last = frames[frames.length - 1];
    if (
      resolveDone !== undefined &&
      frames.length >= 2 &&
      last !== undefined &&
      last.kind === 4 &&
      last.payload.length === 0
    ) {
      resolveDone();
      resolveDone = undefined;
    }
  });

  try {
    const opened = await tcpOpenHandler(table)({ channel: 1, port });
    expect(opened).toEqual({ kind: "success", value: { channel: 1 } });
    table.receive({ kind: 3, channel: 1, payload: encoder.encode("abc") });
    table.receive({ kind: 4, channel: 1, payload: new Uint8Array() });
    await done;
    expect(decoder.decode(concatBytes(received))).toBe("abc");
    expect(frames).toHaveLength(2);
    expect(frames[0]).toEqual({ kind: 3, channel: 1, payload: encoder.encode("done") });
    expect(frames[1]).toEqual({ kind: 4, channel: 1, payload: new Uint8Array() });
  } finally {
    await closeServer(server);
  }
});

test("TRN-45: a reset of the server becomes a broken connection", async () => {
  const sent = new Uint8Array(1000);
  for (let index = 0; index < sent.length; index++) {
    sent[index] = index % 251;
  }
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    socket.write(sent, () => {
      socket.resetAndDestroy();
    });
  });
  const port = await listen(server);
  const frames: Frame[] = [];
  let resolveDone: (() => void) | undefined;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const table = new ForwardTable((frame) => {
    frames.push(frame);
    if (
      resolveDone !== undefined &&
      frame.kind === 4 &&
      frame.payload.length === 1 &&
      frame.payload[0] === 1
    ) {
      resolveDone();
      resolveDone = undefined;
    }
  });

  try {
    const opened = await tcpOpenHandler(table)({ channel: 1, port });
    expect(opened.kind).toBe("success");
    await done;
    const data = concatBytes(
      frames.filter((frame) => frame.kind === 3).map((frame) => frame.payload),
    );
    expect(data).toHaveLength(1000);
    expect(data).toEqual(sent);
    const last = frames[frames.length - 1];
    expect(last?.kind).toBe(4);
    expect(Array.from(last?.payload ?? [])).toEqual([1]);
  } finally {
    await closeServer(server);
  }
});

test("TRN-44: a port without a server is refused", async () => {
  const server = createServer();
  const port = await listen(server);
  await closeServer(server);
  const table = new ForwardTable(() => {});
  const result = await tcpOpenHandler(table)({ channel: 1, port });
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("refused");
    expect(result.message).toBe(`No server answers on port ${port}.`);
  }
  expect(table.reserve(1)).toEqual({ kind: "success", value: true });

  let resolveServerEnd!: () => void;
  const serverEnded = new Promise<void>((resolve) => {
    resolveServerEnd = resolve;
  });
  const endingServer = createServer((socket) => {
    const markEnded = (): void => {
      resolveServerEnd();
    };
    socket.on("end", markEnded);
    socket.on("close", markEnded);
  });
  const endingPort = await listen(endingServer);
  let uncaught: unknown;
  const onUncaught = (error: unknown): void => {
    uncaught = error;
  };
  process.on("uncaughtException", onUncaught);
  try {
    const endingTable = new ForwardTable(() => {});
    const pending = tcpOpenHandler(endingTable)({ channel: 1, port: endingPort });
    endingTable.closeAll();
    const refused = await pending;
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("refused");
      expect(refused.message).toBe("The link ended before the connection opened.");
    }
    await serverEnded;
    expect(uncaught).toBeUndefined();
  } finally {
    process.off("uncaughtException", onUncaught);
    await closeServer(endingServer);
  }
});
