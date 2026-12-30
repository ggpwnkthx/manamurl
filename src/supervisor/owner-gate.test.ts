import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { chmod, unlink, writeFile } from "node:fs/promises";
import { connect, type Socket } from "node:net";
import { join } from "node:path";
import { z } from "zod";
import { LINK_CATALOG, type LinkCatalogEntry } from "../shared/link/catalog";
import { PROTOCOL } from "../shared/link/protocol";
import { type LinkHandlers, LinkSession } from "../shared/link/session";
import { type Outcome, success } from "../shared/outcome";
import type { OwnershipRecord } from "../shared/ownership";
import { makeLinkPair } from "../testing/link-pair";
import { TestClock } from "../testing/test-clock";
import { requestController } from "./supervisor";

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

function operationCount(recordPath: string): number {
  const database = new Database(recordPath);
  try {
    const row = database.query("SELECT COUNT(*) AS count FROM operations").get() as {
      count: number;
    } | null;
    return row?.count ?? 0;
  } finally {
    database.close();
  }
}

function ownerRecord(controllerId: string, controllerName: string): OwnershipRecord {
  return { version: 1, controllerId, controllerName, revision: 1, changedAt: 1 };
}

test("STO-35: each request of a different controller is refused", async () => {
  const owner = ownerRecord("b", "controller b");
  const pair = await makeLinkPair({ owner });
  try {
    const connected = await pair.connectAs("b");
    expect(connected.kind).toBe("success");
    if (connected.kind !== "success") {
      return;
    }
    const link = connected.value;
    const other = { ...owner, controllerId: "c", controllerName: "controller c", revision: 2 };
    await writeFile(pair.ownerFile, JSON.stringify(other));
    const before = operationCount(pair.recordPath);
    const methods = Object.entries(LINK_CATALOG)
      .filter(
        ([name, entry]) => entry.sender === "controller" && name !== "hello" && name !== "ping",
      )
      .map(([name]) => name);
    for (const method of methods) {
      const result = await link.request(method, {});
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.message.startsWith("not_owner: ")).toBe(true);
      }
    }
    expect(operationCount(pair.recordPath)).toBe(before);
  } finally {
    await pair.stop();
  }
});

test("STO-35: a record that is absent or not readable refuses all", async () => {
  const owner = ownerRecord("a", "controller a");
  const pair = await makeLinkPair({ owner });
  try {
    const expectNotKnown = async (): Promise<void> => {
      const result = await pair.link.request("supervisor.report", {});
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("refused");
        expect(result.message).toBe("not_owner: not known");
      }
    };
    await unlink(pair.ownerFile);
    await expectNotKnown();
    await writeFile(pair.ownerFile, "{");
    await expectNotKnown();
    await chmod(pair.ownerFile, 0o000);
    await expectNotKnown();
  } finally {
    await chmod(pair.ownerFile, 0o600).catch(() => undefined);
    await pair.stop();
  }
});

test("STO-36: an agent request goes only to the owner", async () => {
  const owner = ownerRecord("a", "controller a");
  const pair = await makeLinkPair({ owner });
  let otherCalls = 0;
  let other: Client | undefined;
  try {
    const socketPath = join(pair.runDirectory, "control.sock");
    other = await connectClient(socketPath, {
      handlers: {
        "agent.status": async () => {
          otherCalls += 1;
          return success("from the other controller");
        },
      },
      catalog: {
        ...LINK_CATALOG,
        "agent.status": {
          sender: "supervisor",
          seconds: 60,
          repeat: "read",
          params: z.object({}),
          answer: z.string(),
        },
      },
    });
    const hello = await other.session.request("hello", {
      protocols: [1],
      supports: [],
      needs: [],
      controllerId: "b",
    });
    expect(hello.kind).toBe("success");
    if (hello.kind === "success") {
      expect((hello.value as { access?: unknown }).access).toBe("none");
    }

    let ownerRequests = 0;
    const decoder = new TextDecoder();
    pair.filter((frame, to) => {
      if (to === "controller" && frame.kind === 0) {
        try {
          const message = JSON.parse(decoder.decode(frame.payload)) as {
            t?: unknown;
            m?: unknown;
          };
          if (message.t === "req" && message.m === "agent.status") {
            ownerRequests += 1;
          }
        } catch (error) {
          void error;
        }
      }
      return frame;
    });

    const result = await requestController(pair.supervisor, "agent.status", {});
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.message).toBe("not permitted: agent.status");
    }
    expect(ownerRequests).toBe(1);
    expect(otherCalls).toBe(0);
  } finally {
    other?.socket.destroy();
    await pair.stop();
  }
});

test("STO-35: hello gives a different controller no status", async () => {
  const owner = ownerRecord("a", "controller a");
  const pair = await makeLinkPair({ owner });
  let other: Client | undefined;
  try {
    other = await connectClient(join(pair.runDirectory, "control.sock"));
    const result = await other.session.request("hello", {
      protocols: [1],
      supports: [],
      needs: [],
      controllerId: "b",
    });
    expect(result).toEqual({
      kind: "success",
      value: {
        access: "none",
        protocol: PROTOCOL.newest.version,
        owner: { controllerId: owner.controllerId, controllerName: owner.controllerName },
        ownerConnected: true,
      },
    });
  } finally {
    other?.socket.destroy();
    await pair.stop();
  }
});

test("STO-35: requests keep the sequence behind the gate", async () => {
  const calls: string[] = [];
  const resolvers: Array<() => void> = [];
  const gate = (): Promise<Outcome<true, string>> =>
    new Promise((resolve) => {
      resolvers.push(() => resolve(success(true)));
    });
  let supervisor: LinkSession | undefined;
  const controller = new LinkSession({
    side: "controller",
    send(bytes) {
      supervisor?.receive(bytes);
    },
    drop() {},
    clock: new TestClock(0),
    handlers: {},
    onEvent() {},
    onData() {},
  });
  supervisor = new LinkSession({
    side: "supervisor",
    send(bytes) {
      controller.receive(bytes);
    },
    drop() {},
    clock: new TestClock(0),
    handlers: {
      "term.read": async (params) => {
        calls.push((params as { terminal: string }).terminal);
        return success({ lines: [], cut: false });
      },
    },
    onEvent() {},
    onData() {},
    requestGate: gate,
  });
  const first = controller.request("term.read", { terminal: "first" });
  const second = controller.request("term.read", { terminal: "second" });
  expect(resolvers).toHaveLength(2);
  resolvers[1]?.();
  await Promise.resolve();
  expect(calls).toEqual([]);
  resolvers[0]?.();
  const results = await Promise.all([first, second]);
  expect(results).toEqual([
    { kind: "success", value: { lines: [], cut: false } },
    { kind: "success", value: { lines: [], cut: false } },
  ]);
  expect(calls).toEqual(["first", "second"]);
});
