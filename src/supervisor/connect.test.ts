import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TestClock } from "../testing/test-clock";
import { runConnect } from "./connect";

const NO_ANSWER_TEXT = "manamurl: the supervisor does not answer";

function tick(): Promise<void> {
  return new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}

function silentInput(): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({});
}

async function listen(server: Server, socketPath: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

async function closeServer(server: Server): Promise<void> {
  if (!server.listening) {
    return;
  }
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

async function expectSilentTimeout(socketPath: string, ready: Promise<void>): Promise<void> {
  const clock = new TestClock(1_000_000);
  let stderr = "";
  const result = runConnect({
    socketPath,
    stdin: silentInput(),
    stdout: async () => {},
    stderr: (text) => {
      stderr += text;
    },
    clock,
  });
  let settled = false;
  void result.then(() => {
    settled = true;
  });
  await ready;
  await tick();
  clock.advance(14_999);
  await tick();
  expect(settled).toBe(false);
  clock.advance(1);
  await tick();
  expect(await result).toBe(1);
  expect(stderr).toContain(NO_ANSWER_TEXT);
}

test("TRN-29: without a supervisor the command ends after 15 seconds", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-connect-timeout-"));
  try {
    await expectSilentTimeout(join(directory, "absent.sock"), Promise.resolve());

    const stalePath = join(directory, "stale.sock");
    const stale = createServer();
    await listen(stale, stalePath);
    await closeServer(stale);
    await expectSilentTimeout(stalePath, Promise.resolve());

    const silentPath = join(directory, "silent.sock");
    const acceptedSockets: Socket[] = [];
    let connected: () => void = () => {};
    const connection = new Promise<void>((resolve) => {
      connected = resolve;
    });
    const silent = createServer((socket) => {
      acceptedSockets.push(socket);
      connected();
    });
    await listen(silent, silentPath);
    try {
      await expectSilentTimeout(silentPath, connection);
    } finally {
      for (const socket of acceptedSockets) {
        socket.destroy();
      }
      await closeServer(silent);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

function randomBytes(count: number): Uint8Array {
  const bytes = new Uint8Array(count);
  for (let offset = 0; offset < count; offset += 65_536) {
    const end = Math.min(offset + 65_536, count);
    crypto.getRandomValues(bytes.subarray(offset, end));
  }
  return bytes;
}

function appendBytes(chunks: readonly Uint8Array[], total: number): Uint8Array {
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function digest(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function writeAll(socket: Socket, bytes: Uint8Array): Promise<void> {
  return (async () => {
    for (let offset = 0; offset < bytes.length; offset += 65_536) {
      const chunk = bytes.subarray(offset, Math.min(offset + 65_536, bytes.length));
      await new Promise<void>((resolve, reject) => {
        if (socket.destroyed) {
          reject(new Error("the socket is closed"));
          return;
        }
        socket.write(chunk, (error) => {
          if (error !== undefined && error !== null) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    }
  })();
}

test("TRN-29: bytes go unchanged in both directions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-connect-bytes-"));
  const socketPath = join(directory, "control.sock");
  const toServer = randomBytes(1_048_576);
  const toClient = randomBytes(1_048_576);
  const received: Uint8Array[] = [];
  let receivedCount = 0;
  let receivedResolved = false;
  let resolveReceived: () => void = () => {};
  const receivedDone = new Promise<void>((resolve) => {
    resolveReceived = resolve;
  });
  let serverError: Error | undefined;
  const connections: Socket[] = [];

  const server = createServer((connection) => {
    connections.push(connection);
    connection.on("data", (chunk: Buffer) => {
      received.push(new Uint8Array(chunk));
      receivedCount += chunk.length;
      if (!receivedResolved && receivedCount === toServer.length) {
        receivedResolved = true;
        resolveReceived();
      }
    });
    connection.on("error", () => {});
    void writeAll(connection, toClient).catch((error: unknown) => {
      serverError = error instanceof Error ? error : new Error(String(error));
    });
  });

  try {
    await listen(server, socketPath);

    let inputController: ReadableStreamDefaultController<Uint8Array> | undefined;
    const input = new ReadableStream<Uint8Array>({
      start(controller) {
        inputController = controller;
        for (let offset = 0; offset < toServer.length; offset += 65_536) {
          controller.enqueue(toServer.subarray(offset, Math.min(offset + 65_536, toServer.length)));
        }
      },
    });

    const output: Uint8Array[] = [];
    let outputCount = 0;
    let resolveOutput: () => void = () => {};
    const outputDone = new Promise<void>((resolve) => {
      resolveOutput = resolve;
    });
    const clock = new TestClock(0);
    let stderr = "";
    const result = runConnect({
      socketPath,
      stdin: input,
      stdout: async (bytes) => {
        output.push(bytes);
        outputCount += bytes.length;
        if (outputCount >= toClient.length) {
          resolveOutput();
        }
      },
      stderr: (text) => {
        stderr += text;
      },
      clock,
    });

    await outputDone;
    if (inputController === undefined) {
      throw new Error("the input is not ready");
    }
    inputController.close();
    const code = await result;
    expect(code).toBe(0);
    expect(stderr).toBe("");
    await receivedDone;
    expect(serverError).toBeUndefined();
    expect(digest(appendBytes(received, receivedCount))).toBe(digest(toServer));
    expect(digest(appendBytes(output, outputCount))).toBe(digest(toClient));
  } finally {
    for (const connection of connections) {
      connection.destroy();
    }
    await closeServer(server);
    await rm(directory, { recursive: true, force: true });
  }
});
