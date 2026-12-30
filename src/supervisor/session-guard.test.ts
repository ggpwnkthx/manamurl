import { expect, test } from "bun:test";
import { createServer, type Server, type Socket } from "node:net";
import { requestChange } from "../controller/transport/workspace-link";
import { systemClock } from "../shared/clock";
import type { ForwardSocket } from "../shared/forward-channel";
import type { TerminalDetails } from "../shared/link/schemas";
import { newOperationId } from "../shared/records/identifiers";
import { makeLinkPair } from "../testing/link-pair";
import { SequenceIdSource } from "../testing/test-clock";

const encoder = new TextEncoder();

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error): void => {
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

// The terminal is a real child process and the test server is a real socket, so the wait uses the real clock.
async function waitFor<T>(
  check: () => Promise<T | undefined> | T | undefined,
  what: string,
  timeoutMs = 10000,
): Promise<T> {
  const deadline = systemClock.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value !== undefined) {
      return value;
    }
    if (systemClock.now() >= deadline) {
      throw new Error(`timed out waiting for ${what}`);
    }
    await new Promise<void>((resolve) => {
      systemClock.after(5, resolve);
    });
  }
}

function expectRefusal(result: unknown, message: string): void {
  const outcome = result as {
    kind: string;
    reason?: string;
    message?: string;
  };
  expect(outcome.kind).toBe("failure");
  expect(outcome.reason).toBe("refused");
  expect(outcome.message).toBe(message);
}

test("LNK-20: a second identical attach is refused", async () => {
  const pair = await makeLinkPair();
  try {
    const ids = new SequenceIdSource();
    const nextOp = (): string => {
      pair.clock.advance(1);
      return newOperationId(ids, pair.clock);
    };
    const opened = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "shell-1",
        argv: ["sh", "-c", "stty -echo; echo ready; cat"],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      nextOp(),
    );
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    const details = opened.value as TerminalDetails;
    expect(details.terminal).toBe("shell-1");
    expect(details.generation).toBe(1);

    const params = { terminal: "shell-1", generation: details.generation, channel: 1 };
    const first = await pair.link.request("term.attach", params);
    const second = await pair.link.request("term.attach", params);
    expect(first.kind).toBe("success");
    expectRefusal(second, "already_attached: shell-1");

    const decoder = new TextDecoder();
    let output = "";
    pair.filter((frame, to) => {
      if (to === "controller" && frame.kind === 1 && frame.channel === 1) {
        output += decoder.decode(frame.payload, { stream: true });
      }
      return frame;
    });

    await waitFor(async () => {
      const read = await pair.link.request("term.read", { terminal: "shell-1", lines: 10 });
      if (read.kind !== "success") {
        return undefined;
      }
      return (read.value as { lines: string[] }).lines.join("\n").includes("ready")
        ? true
        : undefined;
    }, "the ready line of the terminal");

    const sent = pair.link.sendData({
      kind: 2,
      channel: 1,
      payload: encoder.encode("abc\n"),
    });
    expect(sent.kind).toBe("success");
    await waitFor(() => (output.includes("abc") ? true : undefined), "the output abc");
    expect(output.split("abc")).toHaveLength(2);
  } finally {
    await pair.stop();
  }
});

test("LNK-20: a request for an old generation is refused", async () => {
  const pair = await makeLinkPair();
  try {
    const ids = new SequenceIdSource();
    const nextOp = (): string => {
      pair.clock.advance(1);
      return newOperationId(ids, pair.clock);
    };
    const opened = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "shell-1",
        argv: ["sh"],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      nextOp(),
    );
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    const first = opened.value as TerminalDetails;
    expect(first.generation).toBe(1);

    const closed = await requestChange(pair.link, "term.close", { terminal: "shell-1" }, nextOp());
    expect(closed.kind).toBe("success");

    const reopened = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "shell-1",
        argv: ["sh"],
        env: {},
        cwd: pair.runDirectory,
        cols: 91,
        rows: 27,
      },
      nextOp(),
    );
    expect(reopened.kind).toBe("success");
    if (reopened.kind !== "success") {
      return;
    }
    const second = reopened.value as TerminalDetails;
    expect(second.generation).toBe(2);
    expect(second.cols).toBe(91);
    expect(second.rows).toBe(27);

    const resized = await pair.link.request("term.resize", {
      terminal: "shell-1",
      generation: 1,
      cols: 100,
      rows: 50,
    });
    expectRefusal(resized, "old_generation: shell-1");

    const detached = await pair.link.request("term.detach", {
      terminal: "shell-1",
      generation: 1,
      channel: 1,
    });
    expectRefusal(detached, "old_generation: shell-1");

    const attached = await pair.link.request("term.attach", {
      terminal: "shell-1",
      generation: 2,
      channel: 1,
    });
    expect(attached.kind).toBe("success");
    const sent = pair.link.sendData({
      kind: 2,
      channel: 1,
      payload: encoder.encode("stty size\n"),
    });
    expect(sent.kind).toBe("success");
    const text = await waitFor(async () => {
      const read = await pair.link.request("term.read", { terminal: "shell-1", lines: 10 });
      if (read.kind !== "success") {
        return undefined;
      }
      const current = (read.value as { lines: string[] }).lines.join("\n");
      return current.includes("27 91") ? current : undefined;
    }, "the size of the new terminal");
    expect(text).toContain("27 91");
  } finally {
    await pair.stop();
  }
});

test("LNK-20: a second tcp.open for a channel in use is refused", async () => {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    socket.on("data", (chunk: Buffer) => {
      socket.write(chunk);
    });
  });
  const port = await listen(server);
  const pair = await makeLinkPair();
  const received: Uint8Array[] = [];
  const socket: ForwardSocket = {
    write(data: Uint8Array): boolean {
      received.push(data.slice());
      return true;
    },
    end(): void {},
    reset(): void {},
    pause(): void {},
    resume(): void {},
  };
  try {
    const reserved = pair.link.forwards.reserve(9);
    expect(reserved.kind).toBe("success");
    const channel = pair.link.forwards.open(9, socket);

    const first = await pair.link.request("tcp.open", { channel: 9, port });
    expect(first).toEqual({ kind: "success", value: { channel: 9 } });

    const second = await pair.link.request("tcp.open", { channel: 9, port });
    expectRefusal(second, "The channel is in use.");

    channel.fromSocket(encoder.encode("abc"));
    await waitFor(() => (concatBytes(received).length >= 3 ? true : undefined), "the echoed abc");
    expect(concatBytes(received)).toEqual(encoder.encode("abc"));
  } finally {
    for (const socket of sockets) {
      socket.destroy();
    }
    await pair.stop();
    await closeServer(server);
  }
});
