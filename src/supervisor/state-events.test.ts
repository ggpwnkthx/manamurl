import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HelloAnswer } from "../shared/link/schemas";
import { LinkSession } from "../shared/link/session";
import { success } from "../shared/outcome";
import { SequenceIdSource, TestClock } from "../testing/test-clock";
import { StateEvents } from "./state-events";
import { SupervisorStatus } from "./status";
import { type Supervisor, startSupervisor } from "./supervisor";
import { Terminals } from "./terminals";

const INSTANCE = "0123456789abcdef0123456789abcdef";
const HELLO_PARAMS = { protocols: [1], supports: [], needs: [] };

function portMap(ports: readonly number[]): Map<string, unknown> {
  return new Map(ports.map((port) => [String(port), true]));
}

type Sent = { readonly name: string; readonly data: unknown };

function makeEvents(): { events: StateEvents; sent: Sent[] } {
  const sent: Sent[] = [];
  const events = new StateEvents(INSTANCE, (name, data) => {
    sent.push({ name, data });
  });
  return { events, sent };
}

test("LNK-23: an event contains only the change", () => {
  const { events, sent } = makeEvents();
  const ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  events.publish("ports", portMap(ten));
  const eleven = [...ten, 11];
  events.publish("ports", portMap(eleven));

  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual({
    name: "ports",
    data: {
      instance: INSTANCE,
      revision: 2,
      changes: { set: { "11": true }, removed: [] },
    },
  });
});

test("LNK-23: no change sends no event", () => {
  const { events, sent } = makeEvents();
  events.publish("ports", portMap([80]));
  expect(sent).toHaveLength(1);

  events.publish("ports", portMap([80]));
  expect(sent).toHaveLength(1);
  expect(events.revision()).toBe(1);

  events.publish("ports", portMap([]));
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual({
    name: "ports",
    data: {
      instance: INSTANCE,
      revision: 2,
      changes: { set: {}, removed: ["80"] },
    },
  });
});

test("LNK-23: all events share one counter", () => {
  const { events, sent } = makeEvents();
  events.publish("ports", portMap([80]));
  events.publish(
    "terminals",
    new Map([
      ["t", { terminal: "t", generation: 1, cols: 80, rows: 24, state: "running", exitCode: null }],
    ]),
  );
  events.announce("terminal.lagged", { terminal: "t" });

  expect(sent.map((entry) => (entry.data as { revision: number }).revision)).toEqual([1, 2, 3]);
  expect(events.revision()).toBe(3);
});

function connectClient(socketPath: string): Promise<{
  session: LinkSession;
  socket: Socket;
  events: { name: string; data: unknown }[];
}> {
  const socket = connect({ path: socketPath });
  return new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.once("connect", () => {
      const events: { name: string; data: unknown }[] = [];
      const session = new LinkSession({
        side: "controller",
        send(bytes) {
          socket.write(bytes);
        },
        drop() {
          socket.destroy();
        },
        clock: new TestClock(0),
        handlers: {},
        onEvent(name, data) {
          events.push({ name, data });
        },
        onData() {},
      });
      socket.on("data", (chunk: Buffer) => {
        session.receive(new Uint8Array(chunk));
      });
      resolve({ session, socket, events });
    });
  });
}

test("LNK-23: hello gives the revision of its status", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-state-events-"));
  const runDirectory = join(parent, "run");
  const socketPath = join(runDirectory, "control.sock");
  const clock = new TestClock(0);
  let supervisor: Supervisor | undefined;
  let first: Awaited<ReturnType<typeof connectClient>> | undefined;
  let second: Awaited<ReturnType<typeof connectClient>> | undefined;
  let terminals: Terminals | undefined;

  try {
    terminals = new Terminals({
      clock,
      onChange: () => {
        status.terminalsChanged();
      },
    });
    const status = new SupervisorStatus({
      clock,
      terminals: () => terminals?.list() ?? [],
      readPorts: async () => success([]),
    });
    const started = await startSupervisor({
      runDirectory,
      clock,
      ids: new SequenceIdSource(),
      parts: [terminals, status],
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    first = await connectClient(socketPath);
    const firstHello = await first.session.request("hello", HELLO_PARAMS);
    expect(firstHello.kind).toBe("success");

    const opened = await first.session.request("term.open", {
      terminal: "t",
      op: "a".repeat(32),
      argv: ["cat"],
      env: {},
      cwd: runDirectory,
      cols: 80,
      rows: 24,
    });
    expect(opened.kind).toBe("success");

    const deadline = Date.now() + 5000;
    while (first.events.length === 0 && Date.now() < deadline) {
      await Bun.sleep(5);
    }
    const last = first.events[first.events.length - 1];
    expect(last).toBeDefined();
    if (last === undefined) {
      return;
    }
    const lastRevision = (last.data as { revision: number }).revision;

    first.socket.destroy();
    first = undefined;

    second = await connectClient(socketPath);
    const hello = await second.session.request("hello", HELLO_PARAMS);
    expect(hello.kind).toBe("success");
    if (hello.kind === "success") {
      const answer = hello.value as HelloAnswer;
      expect(answer.revision).toBe(lastRevision);
      expect(Array.isArray(answer.terminals)).toBe(true);
      const list = answer.terminals as { terminal: string }[];
      expect(list.map((entry) => entry.terminal)).toContain("t");
    }
  } finally {
    first?.socket.destroy();
    second?.socket.destroy();
    await terminals?.stop();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await rm(parent, { recursive: true, force: true });
  }
});
