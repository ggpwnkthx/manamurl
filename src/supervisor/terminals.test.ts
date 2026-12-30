import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SerializeAddon } from "@xterm/addon-serialize";
import { Terminal as HeadlessTerminal } from "@xterm/headless";
import { systemClock } from "../shared/clock";
import { systemIdSource } from "../shared/id-source";
import type { Frame } from "../shared/link/frames";
import { LinkSession } from "../shared/link/session";
import { newOperationId } from "../shared/records/identifiers";
import { type Supervisor, startSupervisor } from "./supervisor";
import { Terminals } from "./terminals";

const HELLO_PARAMS = { protocols: [1], supports: [], needs: [] };
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const nextOp = (): string => newOperationId(systemIdSource, systemClock);

type Client = {
  readonly session: LinkSession;
  readonly socket: Socket;
  readonly frames: Frame[];
};

function sessionOf(client: Client | undefined): LinkSession {
  if (client === undefined) {
    throw new Error("the client is not connected");
  }
  return client.session;
}

function connectClient(socketPath: string): Promise<Client> {
  const socket = connect({ path: socketPath });
  const frames: Frame[] = [];
  return new Promise<Client>((resolve, reject) => {
    socket.once("error", reject);
    socket.once("connect", () => {
      const session = new LinkSession({
        side: "controller",
        send(bytes) {
          socket.write(bytes);
        },
        drop() {
          socket.destroy();
        },
        clock: systemClock,
        handlers: {},
        onEvent() {},
        onData(frame) {
          frames.push(frame);
        },
      });
      socket.on("data", (chunk: Buffer) => {
        session.receive(new Uint8Array(chunk));
      });
      resolve({ session, socket, frames });
    });
  });
}

async function hello(session: LinkSession): Promise<void> {
  const result = await session.request("hello", HELLO_PARAMS);
  expect(result.kind).toBe("success");
}

async function call(session: LinkSession, method: string, params: unknown): Promise<unknown> {
  const result = await session.request(method, params);
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(`${method} failed: ${result.message}`);
  }
  return result.value;
}

// A real terminal process needs a real time limit for the wait.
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

function framesOn(frames: Frame[], channel: number): Frame[] {
  return frames.filter((frame) => frame.kind === 1 && frame.channel === channel);
}

test("CMP-6: a client gets the screen before new output", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-terminals-"));
  const runDirectory = join(parent, "run");
  const clock = systemClock;
  const terminals = new Terminals({ clock });
  let supervisor: Supervisor | undefined;
  let client: Client | undefined;

  try {
    const started = await startSupervisor({
      runDirectory,
      clock,
      ids: systemIdSource,
      parts: [terminals],
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    client = await connectClient(join(runDirectory, "control.sock"));
    await hello(sessionOf(client));

    const opened = await call(sessionOf(client), "term.open", {
      terminal: "shell",
      op: nextOp(),
      argv: ["sh", "-c", "printf '\\033[31mred\\033[0m'; cat"],
      env: {},
      cwd: parent,
      cols: 80,
      rows: 24,
    });
    expect(opened).toEqual({
      state: "done",
      result: {
        terminal: "shell",
        generation: 1,
        cols: 80,
        rows: 24,
        state: "running",
        exitCode: null,
      },
    });

    await waitFor(async () => {
      const read = (await call(sessionOf(client), "term.read", {
        terminal: "shell",
        lines: 10,
      })) as { lines: string[] };
      return read.lines.join("\n").includes("red") ? true : undefined;
    }, "the red output of the shell");

    const first = (await call(sessionOf(client), "term.attach", {
      terminal: "shell",
      generation: 1,
      channel: 1,
    })) as { cols: number; rows: number; screen: string };
    expect(first.cols).toBe(80);
    expect(first.rows).toBe(24);
    expect(first.screen).toContain("red");
    expect(first.screen).toContain("[31m");

    const second = (await call(sessionOf(client), "term.attach", {
      terminal: "shell",
      generation: 1,
      channel: 2,
    })) as { cols: number; rows: number; screen: string };
    expect(second.screen).toBe(first.screen);

    const sent = sessionOf(client).sendData({
      kind: 2,
      channel: 1,
      payload: encoder.encode("x"),
    });
    expect(sent.kind).toBe("success");

    await waitFor(() => {
      const firstChannel = framesOn(client?.frames ?? [], 1).some((frame) =>
        decoder.decode(frame.payload).includes("x"),
      );
      const secondChannel = framesOn(client?.frames ?? [], 2).some((frame) =>
        decoder.decode(frame.payload).includes("x"),
      );
      return firstChannel && secondChannel ? true : undefined;
    }, "the input on both channels");
  } finally {
    client?.socket.destroy();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await terminals.stop();
    await rm(parent, { recursive: true, force: true });
  }
});

test("CMP-6: output during an attach comes one time", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-terminals-"));
  const runDirectory = join(parent, "run");
  const clock = systemClock;
  const terminals = new Terminals({ clock });
  let supervisor: Supervisor | undefined;
  let client: Client | undefined;

  try {
    const started = await startSupervisor({
      runDirectory,
      clock,
      ids: systemIdSource,
      parts: [terminals],
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    client = await connectClient(join(runDirectory, "control.sock"));
    await hello(sessionOf(client));

    await call(sessionOf(client), "term.open", {
      terminal: "many",
      op: nextOp(),
      argv: ["sh", "-c", "for i in $(seq 1 5000); do echo L$i.; done; cat"],
      env: {},
      cwd: parent,
      cols: 80,
      rows: 24,
    });

    const first = (await call(sessionOf(client), "term.attach", {
      terminal: "many",
      generation: 1,
      channel: 1,
    })) as { cols: number; rows: number; screen: string };

    await waitFor(async () => {
      const read = (await call(sessionOf(client), "term.read", {
        terminal: "many",
        lines: 5,
      })) as { lines: string[] };
      return read.lines.join("\n").includes("L5000.") ? true : undefined;
    }, "the end of the terminal output");

    const channelFrames = framesOn(client.frames, 1);
    expect(channelFrames.length).toBeGreaterThan(0);

    const replay = new HeadlessTerminal({
      cols: 80,
      rows: 24,
      scrollback: 2000,
      allowProposedApi: true,
    });
    const serializer = new SerializeAddon();
    replay.loadAddon(serializer);
    await new Promise<void>((resolve) => {
      replay.write(first.screen, () => resolve());
    });
    for (const frame of channelFrames) {
      await new Promise<void>((resolve) => {
        replay.write(frame.payload, () => resolve());
      });
    }

    const second = (await call(sessionOf(client), "term.attach", {
      terminal: "many",
      generation: 1,
      channel: 2,
    })) as { cols: number; rows: number; screen: string };
    expect(serializer.serialize()).toBe(second.screen);
  } finally {
    client?.socket.destroy();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await terminals.stop();
    await rm(parent, { recursive: true, force: true });
  }
});

test("CMP-5: the terminal and its process belong to the supervisor", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-terminals-"));
  const runDirectory = join(parent, "run");
  const clock = systemClock;
  const terminals = new Terminals({ clock });
  let supervisor: Supervisor | undefined;
  let client: Client | undefined;

  try {
    const started = await startSupervisor({
      runDirectory,
      clock,
      ids: systemIdSource,
      parts: [terminals],
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    client = await connectClient(join(runDirectory, "control.sock"));
    await hello(sessionOf(client));

    await call(sessionOf(client), "term.open", {
      terminal: "owner",
      op: nextOp(),
      argv: ["sh", "-c", "echo $PPID; cat"],
      env: {},
      cwd: parent,
      cols: 80,
      rows: 24,
    });

    const parentNumber = String(process.pid);
    const printed = await waitFor(async () => {
      const read = (await call(sessionOf(client), "term.read", {
        terminal: "owner",
        lines: 10,
      })) as { lines: string[] };
      const lines = read.lines.map((line) => line.trim());
      return lines.includes(parentNumber) ? lines : undefined;
    }, "the parent process number in the terminal");
    expect(printed).toContain(parentNumber);

    await call(sessionOf(client), "term.attach", {
      terminal: "owner",
      generation: 1,
      channel: 1,
    });

    client.socket.destroy();
    await waitFor(
      () => (supervisor?.session() === undefined ? true : undefined),
      "the end of the first link",
    );
    client = undefined;

    client = await connectClient(join(runDirectory, "control.sock"));
    await hello(sessionOf(client));
    const running = await call(sessionOf(client), "term.state", { terminal: "owner" });
    expect(running).toEqual({ state: "running", exitCode: null });

    await call(sessionOf(client), "term.open", {
      terminal: "sized",
      op: nextOp(),
      argv: ["sh"],
      env: {},
      cwd: parent,
      cols: 80,
      rows: 24,
    });
    await call(sessionOf(client), "term.attach", {
      terminal: "sized",
      generation: 1,
      channel: 2,
    });
    const resized = await call(sessionOf(client), "term.resize", {
      terminal: "sized",
      generation: 1,
      cols: 100,
      rows: 30,
    });
    expect(resized).toBe(true);
    const command = sessionOf(client).sendData({
      kind: 2,
      channel: 2,
      payload: encoder.encode("stty size\n"),
    });
    expect(command.kind).toBe("success");
    await waitFor(async () => {
      const read = (await call(sessionOf(client), "term.read", {
        terminal: "sized",
        lines: 10,
      })) as { lines: string[] };
      return read.lines.join("\n").includes("30 100") ? true : undefined;
    }, "the size of the resized terminal");

    await call(sessionOf(client), "term.open", {
      terminal: "ended",
      op: nextOp(),
      argv: ["sh", "-c", "exit 3"],
      env: {},
      cwd: parent,
      cols: 80,
      rows: 24,
    });
    const ended = await waitFor(async () => {
      const answer = await call(sessionOf(client), "term.state", { terminal: "ended" });
      const state = answer as { state: string; exitCode: number | null };
      return state.state === "ended" ? state : undefined;
    }, "the exit of the ended terminal");
    expect(ended).toEqual({ state: "ended", exitCode: 3 });
  } finally {
    client?.socket.destroy();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await terminals.stop();
    await rm(parent, { recursive: true, force: true });
  }
});
