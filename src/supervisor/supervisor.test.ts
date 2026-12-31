import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { systemIdSource } from "../shared/id-source";
import { LINK_CATALOG, type LinkCatalogEntry } from "../shared/link/catalog";
import type { HelloAnswer } from "../shared/link/schemas";
import { type LinkHandlers, LinkSession } from "../shared/link/session";
import { success } from "../shared/outcome";
import { TestClock } from "../testing/test-clock";
import {
  requestController,
  type Supervisor,
  type SupervisorPart,
  startSupervisor,
} from "./supervisor";

const HELLO_PARAMS = { protocols: [1], supports: [], needs: [] };

const NOT_KNOWN_FIELDS: readonly string[] = [
  "kernel",
  "limits",
  "agent",
  "terminals",
  "ports",
  "engine",
  "tests",
  "prompted",
];

type Client = {
  readonly session: LinkSession;
  readonly socket: Socket;
};

type ClientOptions = {
  handlers?: LinkHandlers;
  catalog?: Record<string, LinkCatalogEntry>;
};

function connectClient(socketPath: string, options: ClientOptions = {}): Promise<Client> {
  const socket = connect({ path: socketPath });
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
        clock: new TestClock(0),
        handlers: options.handlers ?? {},
        onEvent() {},
        onData() {},
        ...(options.catalog === undefined ? {} : { catalog: options.catalog }),
      });
      socket.on("data", (chunk: Buffer) => {
        session.receive(new Uint8Array(chunk));
      });
      resolve({ session, socket });
    });
  });
}

test("LNK-2: the supervisor answers hello and ping", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-supervisor-"));
  const runDirectory = join(parent, "run");
  const socketPath = join(runDirectory, "control.sock");
  let supervisor: Supervisor | undefined;
  let client: Client | undefined;
  let secondClient: Client | undefined;
  let firstInstance = "";

  try {
    const started = await startSupervisor({
      runDirectory,
      clock: new TestClock(0),
      ids: systemIdSource,
      parts: [],
      workspaceRoot: join(parent, "workspace"),
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    expect((await stat(runDirectory)).mode & 0o777).toBe(0o700);
    expect((await stat(socketPath)).mode & 0o777).toBe(0o600);

    client = await connectClient(socketPath);
    const hello = await client.session.request("hello", HELLO_PARAMS);
    expect(hello.kind).toBe("success");
    if (hello.kind === "success") {
      const answer = hello.value as HelloAnswer;
      expect(answer.protocol).toBe(1);
      expect(answer.instance).toMatch(/^[0-9a-f]{32}$/);
      expect(answer.revision).toBe(0);
      expect(answer.supports).toEqual(["tcp.confirm", "file.version", "engine.details"]); // Q-187: M2-S10-T08 adds engine.details
      expect(answer.needs).toEqual([]);
      for (const field of NOT_KNOWN_FIELDS) {
        expect(answer[field as keyof HelloAnswer]).toBe("not_known");
      }
      expect(answer).not.toHaveProperty("name");
      expect(answer.repository).toBe("not_complete");
      firstInstance = answer.instance;
    }

    const ping = await client.session.request("ping", {});
    expect(ping).toEqual({ kind: "success", value: "pong" });

    client.socket.destroy();
    client = undefined;
    await supervisor.stop();
    supervisor = undefined;
    expect(existsSync(socketPath)).toBe(false);

    const second = await startSupervisor({
      runDirectory,
      clock: new TestClock(0),
      ids: systemIdSource,
      parts: [],
    });
    expect(second.kind).toBe("success");
    if (second.kind !== "success") {
      return;
    }
    supervisor = second.value;

    secondClient = await connectClient(socketPath);
    const secondHello = await secondClient.session.request("hello", HELLO_PARAMS);
    expect(secondHello.kind).toBe("success");
    if (secondHello.kind === "success") {
      const answer = secondHello.value as HelloAnswer;
      expect(answer.instance).not.toBe(firstInstance);
    }
  } finally {
    client?.socket.destroy();
    secondClient?.socket.destroy();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await rm(parent, { recursive: true, force: true });
  }
});

test("LNK-2: a damaged connection does not end the supervisor", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-supervisor-"));
  const runDirectory = join(parent, "run");
  const socketPath = join(runDirectory, "control.sock");
  let supervisor: Supervisor | undefined;
  let client: Client | undefined;
  let damaged: Socket | undefined;

  try {
    const started = await startSupervisor({
      runDirectory,
      clock: new TestClock(0),
      ids: systemIdSource,
      parts: [],
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    damaged = connect({ path: socketPath });
    await new Promise<void>((resolve, reject) => {
      damaged?.once("connect", () => resolve());
      damaged?.once("error", reject);
    });
    const ended = new Promise<void>((resolve) => {
      damaged?.once("end", () => resolve());
      damaged?.once("close", () => resolve());
    });
    damaged.write(Buffer.from([0, 0, 0, 4]));
    await ended;

    client = await connectClient(socketPath);
    const pong = await client.session.request("ping", {});
    expect(pong).toEqual({ kind: "success", value: "pong" });

    const notADirectory = join(parent, "plain-file");
    await writeFile(notADirectory, "not a directory");
    const failed = await startSupervisor({
      runDirectory: notADirectory,
      clock: new TestClock(0),
      ids: systemIdSource,
      parts: [],
    });
    expect(failed.kind).toBe("failure");
    if (failed.kind === "failure") {
      expect(failed.reason).toBe("cannot_listen");
      expect(failed.message).toBe("the supervisor cannot listen on its socket");
    }
  } finally {
    damaged?.destroy();
    client?.socket.destroy();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await rm(parent, { recursive: true, force: true });
  }
});

test("LNK-2: a part adds its operations and its data", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-supervisor-"));
  const runDirectory = join(parent, "run");
  const socketPath = join(runDirectory, "control.sock");
  let supervisor: Supervisor | undefined;
  let client: Client | undefined;
  let closedCalls = 0;
  let resolveClosed: (() => void) | undefined;
  const closed = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });

  const part: SupervisorPart = {
    handlers: () => ({
      "term.state": async (params) => {
        const terminal = (params as { terminal: string }).terminal;
        return success({ state: "ended", exitCode: terminal.length });
      },
    }),
    hello: () => ({ ports: [3000, 4000] }),
    onLinkClosed: () => {
      closedCalls += 1;
      resolveClosed?.();
    },
  };

  try {
    const started = await startSupervisor({
      runDirectory,
      clock: new TestClock(0),
      ids: systemIdSource,
      parts: [part],
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    client = await connectClient(socketPath);
    const hello = await client.session.request("hello", HELLO_PARAMS);
    expect(hello.kind).toBe("success");
    if (hello.kind === "success") {
      const answer = hello.value as HelloAnswer;
      expect(answer.ports).toEqual([3000, 4000]);
    }

    const state = await client.session.request("term.state", { terminal: "main" });
    expect(state).toEqual({
      kind: "success",
      value: { state: "ended", exitCode: 4 },
    });

    client.socket.end();
    await closed;
    expect(closedCalls).toBe(1);

    await supervisor.stop();
    supervisor = undefined;
    expect(closedCalls).toBe(1);
  } finally {
    client?.socket.destroy();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await rm(parent, { recursive: true, force: true });
  }
});

test("LNK-37: the supervisor does not use an absent function of the controller", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-supervisor-"));
  const runDirectory = join(parent, "run");
  const socketPath = join(runDirectory, "control.sock");
  let supervisor: Supervisor | undefined;
  let client: Client | undefined;
  let controllerRequests = 0;

  const catalog: Record<string, LinkCatalogEntry> = {
    ...LINK_CATALOG,
    "device.open": {
      sender: "supervisor",
      seconds: 15,
      repeat: "session",
      params: z.unknown(),
      answer: z.unknown(),
    },
  };

  try {
    const started = await startSupervisor({
      runDirectory,
      clock: new TestClock(0),
      ids: systemIdSource,
      parts: [],
      catalog,
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    const clientOptions = {
      handlers: {
        "device.open": async () => {
          controllerRequests += 1;
          return success({});
        },
      },
      catalog,
    };

    client = await connectClient(socketPath, clientOptions);
    const hello = await client.session.request("hello", {
      protocols: [1],
      supports: [],
      needs: [],
    });
    expect(hello.kind).toBe("success");

    const result = await requestController(supervisor, "device.open", {});
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("function_absent");
    }
    expect(controllerRequests).toBe(0);

    client.socket.destroy();
    client = undefined;
    const second = await connectClient(socketPath, clientOptions);
    client = second;
    const secondHello = await second.session.request("hello", {
      protocols: [1],
      supports: ["devices"],
      needs: [],
    });
    expect(secondHello.kind).toBe("success");

    const present = await requestController(supervisor, "device.open", {});
    expect(present).toEqual({ kind: "success", value: {} });
    expect(controllerRequests).toBe(1);
  } finally {
    client?.socket.destroy();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await rm(parent, { recursive: true, force: true });
  }
});

test("CMP-24: one bad frame closes only its link", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-supervisor-"));
  const runDirectory = join(parent, "run");
  const socketPath = join(runDirectory, "control.sock");
  let supervisor: Supervisor | undefined;
  let first: Client | undefined;
  let second: Client | undefined;
  const terminalList = [
    { terminal: "keep", generation: 1, cols: 80, rows: 24, state: "running", exitCode: null },
  ];
  const part: SupervisorPart = {
    hello: () => ({ terminals: terminalList }),
  };

  try {
    const started = await startSupervisor({
      runDirectory,
      clock: new TestClock(0),
      ids: systemIdSource,
      parts: [part],
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    supervisor = started.value;

    first = await connectClient(socketPath);
    second = await connectClient(socketPath);
    const firstHello = await first.session.request("hello", HELLO_PARAMS);
    expect(firstHello.kind).toBe("success");
    const secondHello = await second.session.request("hello", HELLO_PARAMS);
    expect(secondHello.kind).toBe("success");
    if (secondHello.kind === "success") {
      expect((secondHello.value as HelloAnswer).terminals).toEqual(terminalList);
    }

    const closed = new Promise<void>((resolve) => {
      first?.socket.once("end", () => resolve());
      first?.socket.once("close", () => resolve());
    });
    first.socket.write(Buffer.from([0, 0, 0, 4]));
    await closed;

    const pong = await second.session.request("ping", {});
    expect(pong).toEqual({ kind: "success", value: "pong" });
    const again = await second.session.request("hello", HELLO_PARAMS);
    expect(again.kind).toBe("success");
    if (again.kind === "success") {
      expect((again.value as HelloAnswer).terminals).toEqual(terminalList);
    }
  } finally {
    first?.socket.destroy();
    second?.socket.destroy();
    if (supervisor !== undefined) {
      await supervisor.stop();
    }
    await rm(parent, { recursive: true, force: true });
  }
});
