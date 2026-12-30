import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { TestClock } from "../../testing/test-clock";
import { failure, type Outcome, success } from "../outcome";
import { LINK_CATALOG, type LinkCatalogEntry } from "./catalog";
import { encodeFrame, type Frame } from "./frames";
import { type LinkHandlers, LinkSession, type RequestReason } from "./session";

const textEncoder = new TextEncoder();

type SideEvents = {
  sent: Uint8Array[];
  drops: string[];
  events: Array<{ name: string; data: unknown }>;
  data: Frame[];
};

type Pair = {
  clock: TestClock;
  controller: LinkSession;
  supervisor: LinkSession;
  controllerSide: SideEvents;
  supervisorSide: SideEvents;
};

function newSide(): SideEvents {
  return { sent: [], drops: [], events: [], data: [] };
}

function makePair(options: {
  clock?: TestClock;
  controllerHandlers?: LinkHandlers;
  supervisorHandlers?: LinkHandlers;
  controllerCatalog?: Record<string, LinkCatalogEntry>;
  supervisorCatalog?: Record<string, LinkCatalogEntry>;
}): Pair {
  const clock = options.clock ?? new TestClock(0);
  const controllerSide = newSide();
  const supervisorSide = newSide();
  let controller: LinkSession | undefined;
  let supervisor: LinkSession | undefined;

  controller = new LinkSession({
    side: "controller",
    send(bytes) {
      controllerSide.sent.push(bytes);
      if (supervisor !== undefined) {
        supervisor.receive(bytes);
      }
    },
    drop(cause) {
      controllerSide.drops.push(cause);
    },
    clock,
    handlers: options.controllerHandlers ?? {},
    onEvent(name, data) {
      controllerSide.events.push({ name, data });
    },
    onData(frame) {
      controllerSide.data.push(frame);
    },
    ...(options.controllerCatalog === undefined ? {} : { catalog: options.controllerCatalog }),
  });
  supervisor = new LinkSession({
    side: "supervisor",
    send(bytes) {
      supervisorSide.sent.push(bytes);
      if (controller !== undefined) {
        controller.receive(bytes);
      }
    },
    drop(cause) {
      supervisorSide.drops.push(cause);
    },
    clock,
    handlers: options.supervisorHandlers ?? {},
    onEvent(name, data) {
      supervisorSide.events.push({ name, data });
    },
    onData(frame) {
      supervisorSide.data.push(frame);
    },
    ...(options.supervisorCatalog === undefined ? {} : { catalog: options.supervisorCatalog }),
  });

  return { clock, controller, supervisor, controllerSide, supervisorSide };
}

function messageBytes(message: unknown): Uint8Array {
  const encoded = encodeFrame({
    kind: 0,
    channel: 0,
    payload: textEncoder.encode(JSON.stringify(message)),
  });
  if (encoded.kind !== "success") {
    throw new Error("the test message does not fit in a frame");
  }
  return encoded.value;
}

function silent(): Promise<Outcome<unknown, string>> {
  return new Promise(() => {});
}

describe("the link session", () => {
  test("TRN-40 TRN-41 TRN-42: a request ends in one of three ways", async () => {
    const clock = new TestClock(0);
    const pair = makePair({
      clock,
      controllerHandlers: {
        "agent.status": silent,
      },
      supervisorHandlers: {
        ping: async () => success("pong"),
        "term.read": async (params) => {
          const terminal = (params as { terminal?: string }).terminal;
          if (terminal === "fail") {
            return failure("x", "bad port");
          }
          return silent();
        },
      },
      controllerCatalog: {
        ...LINK_CATALOG,
        "agent.status": {
          sender: "supervisor",
          seconds: 60,
          repeat: "read",
          params: z.object({}),
          answer: z.object({}),
        },
      },
    });

    const pong = await pair.controller.request("ping", {});
    expect(pong).toEqual({ kind: "success", value: "pong" });

    const failed = await pair.controller.request("term.read", { terminal: "fail" });
    expect(failed.kind).toBe("failure");
    if (failed.kind === "failure") {
      expect(failed.reason).toBe("refused");
      expect(failed.message).toBe("bad port");
    }

    const timed: Promise<Outcome<unknown, RequestReason>> = pair.controller.request(
      "term.read",
      { terminal: "silent" },
      20000,
    );
    let timedResult: Outcome<unknown, RequestReason> | undefined;
    void timed.then((result) => {
      timedResult = result;
    });
    clock.advance(19999);
    await Promise.resolve();
    expect(timedResult).toBeUndefined();
    clock.advance(1);
    const timeout = await timed;
    expect(timeout.kind).toBe("unknown");
    if (timeout.kind === "unknown") {
      expect(timeout.cause).toBe("timeout");
      expect(timeout.message).toBe("the request has no answer before its time limit");
    }

    const controllerOpen = pair.controller.request("term.read", { terminal: "silent" }, 20000);
    const supervisorOpen = pair.supervisor.request("agent.status", {});
    pair.controller.close();
    const lostByController = await controllerOpen;
    expect(lostByController.kind).toBe("unknown");
    if (lostByController.kind === "unknown") {
      expect(lostByController.cause).toBe("connection_lost");
      expect(lostByController.message).toBe("the link is closed before the answer");
    }
    let supervisorSettled = false;
    void supervisorOpen.then(() => {
      supervisorSettled = true;
    });
    await Promise.resolve();
    expect(supervisorSettled).toBe(false);
    pair.supervisor.close();
    const lostBySupervisor = await supervisorOpen;
    expect(lostBySupervisor.kind).toBe("unknown");
    if (lostBySupervisor.kind === "unknown") {
      expect(lostBySupervisor.cause).toBe("connection_lost");
      expect(lostBySupervisor.message).toBe("the link is closed before the answer");
    }
  });

  test("LNK-3: an answer has the number and the data of its request", async () => {
    const waiting: Array<{
      terminal: string;
      resolve: (value: Outcome<unknown, string>) => void;
    }> = [];
    const pair = makePair({
      supervisorHandlers: {
        "term.read": (params) =>
          new Promise<Outcome<unknown, string>>((resolve) => {
            const terminal = (params as { terminal: string }).terminal;
            waiting.push({ terminal, resolve });
            if (waiting.length === 3) {
              for (const item of [...waiting].reverse()) {
                item.resolve(success({ lines: [item.terminal], cut: false }));
              }
            }
          }),
      },
    });

    const first = pair.controller.request("term.read", { terminal: "a" });
    const second = pair.controller.request("term.read", { terminal: "b" });
    const third = pair.controller.request("term.read", { terminal: "c" });
    const results = await Promise.all([first, second, third]);

    const texts = results.map((result) => {
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        return (result.value as { lines: string[] }).lines[0] ?? "";
      }
      return "not success";
    });
    expect(texts).toEqual(["a", "b", "c"]);
  });

  test("LNK-5: an event gets no answer", async () => {
    const pair = makePair({});
    const valid = {
      instance: "a".repeat(32),
      revision: 1,
      changes: { set: {}, removed: [] },
    };

    pair.supervisor.notify("ports", valid);
    pair.supervisor.notify("ports", 5);
    pair.supervisor.notify("nothing", valid);
    await Promise.resolve();

    expect(pair.controllerSide.sent).toHaveLength(0);
    expect(pair.controllerSide.events).toEqual([{ name: "ports", data: valid }]);
  });

  test("LNK-6: an unknown method or a wrong parameter runs no handler", async () => {
    const calls: string[] = [];
    const handler =
      (name: string): LinkHandlers[string] =>
      async () => {
        calls.push(name);
        return success({});
      };
    const pair = makePair({
      controllerHandlers: {
        ping: async () => {
          calls.push("controller ping");
          return success("pong");
        },
      },
      supervisorHandlers: {
        nothing: handler("nothing"),
        ping: async () => {
          calls.push("ping");
          return success("pong");
        },
        "fs.write": handler("fs.write"),
        "term.read": handler("term.read"),
      },
    });

    const unknown = await pair.controller.request("nothing", {}, 20000);
    expect(unknown.kind).toBe("failure");
    if (unknown.kind === "failure") {
      expect(unknown.reason).toBe("refused");
      expect(unknown.message).toBe("not permitted: nothing");
    }

    const wrongSender = await pair.supervisor.request("ping", {});
    expect(wrongSender.kind).toBe("failure");
    if (wrongSender.kind === "failure") {
      expect(wrongSender.reason).toBe("refused");
      expect(wrongSender.message).toBe("not permitted: ping");
    }

    pair.controller.setPeerFunctions(["file.version"]);
    const notReady = await pair.controller.request("fs.write", {});
    expect(notReady.kind).toBe("failure");
    if (notReady.kind === "failure") {
      expect(notReady.reason).toBe("refused");
      expect(notReady.message).toBe("not permitted: fs.write");
    }

    const badParams = await pair.controller.request("term.read", { terminal: 5 });
    expect(badParams.kind).toBe("failure");
    if (badParams.kind === "failure") {
      expect(badParams.reason).toBe("refused");
      expect(badParams.message).toBe("bad parameters: term.read");
    }

    expect(calls).toEqual([]);
    const pong = await pair.controller.request("ping", {});
    expect(pong).toEqual({ kind: "success", value: "pong" });
  });

  test("LNK-7: an answer of an old session has no effect", async () => {
    const clock = new TestClock(0);
    const firstSent: Uint8Array[] = [];
    const secondSent: Uint8Array[] = [];
    const first = new LinkSession({
      side: "controller",
      send(bytes) {
        firstSent.push(bytes);
      },
      drop() {},
      clock,
      handlers: {},
      onEvent() {},
      onData() {},
    });
    const second = new LinkSession({
      side: "controller",
      send(bytes) {
        secondSent.push(bytes);
      },
      drop() {},
      clock,
      handlers: {},
      onEvent() {},
      onData() {},
    });

    const oldRequest = first.request("term.read", { terminal: "a" });
    first.close();
    const oldResult = await oldRequest;
    expect(oldResult.kind).toBe("unknown");

    const newRequest = second.request("term.read", { terminal: "b" });
    let newResult: Outcome<unknown, RequestReason> | undefined;
    void newRequest.then((result) => {
      newResult = result;
    });

    first.receive(
      messageBytes({
        t: "res",
        id: 1,
        ok: true,
        r: { lines: ["late answer"], cut: false },
      }),
    );
    await Promise.resolve();
    expect(newResult).toBeUndefined();

    second.receive(
      messageBytes({
        t: "res",
        id: 1,
        ok: true,
        r: { lines: ["right answer"], cut: false },
      }),
    );
    const answer = await newRequest;
    expect(answer).toEqual({
      kind: "success",
      value: { lines: ["right answer"], cut: false },
    });
    expect(firstSent).toHaveLength(1);
    expect(secondSent).toHaveLength(1);
  });

  test("LNK-11 LNK-13: an absent function is refused and not replaced", async () => {
    const pair = makePair({});

    const devicesPut = await pair.controller.request("devices.put", {}, 20000);
    expect(devicesPut.kind).toBe("failure");
    if (devicesPut.kind === "failure") {
      expect(devicesPut.reason).toBe("function_absent");
      expect(devicesPut.message).toBe("devices");
    }

    const fileWrite = await pair.controller.request("fs.write", {}, 20000);
    expect(fileWrite.kind).toBe("failure");
    if (fileWrite.kind === "failure") {
      expect(fileWrite.reason).toBe("function_absent");
      expect(fileWrite.message).toBe("file.version");
    }

    const deviceOpen = await pair.supervisor.request("device.open", {}, 20000);
    expect(deviceOpen.kind).toBe("failure");
    if (deviceOpen.kind === "failure") {
      expect(deviceOpen.reason).toBe("function_absent");
      expect(deviceOpen.message).toBe("devices");
    }

    expect(pair.controllerSide.sent).toHaveLength(0);
    expect(pair.supervisorSide.sent).toHaveLength(0);
  });

  test("LNK-11: a confirmed function goes out", async () => {
    const devicesEntry: LinkCatalogEntry = {
      sender: "controller",
      seconds: 20,
      repeat: "change",
      params: z.object({}),
      answer: z.object({ received: z.literal(true) }),
    };
    const catalog = { ...LINK_CATALOG, "devices.put": devicesEntry };
    let arrivals = 0;
    const pair = makePair({
      controllerCatalog: catalog,
      supervisorCatalog: catalog,
      supervisorHandlers: {
        "devices.put": async () => {
          arrivals += 1;
          return success({ received: true });
        },
      },
    });
    pair.controller.setPeerFunctions(["devices", "zz"]);
    expect(pair.controller.peerSupports("devices")).toBe(true);
    expect(pair.controller.peerSupports("tcp.confirm")).toBe(false);

    const result = await pair.controller.request("devices.put", {});
    expect(result).toEqual({ kind: "success", value: { received: true } });
    expect(arrivals).toBe(1);
    expect(pair.controllerSide.sent).toHaveLength(1);
  });

  test("LNK-8: an answer without a mandatory field is not known", async () => {
    const clock = new TestClock(0);
    const sent: Uint8Array[] = [];
    const session = new LinkSession({
      side: "controller",
      send(bytes) {
        sent.push(bytes);
      },
      drop() {},
      clock,
      handlers: {},
      onEvent() {},
      onData() {},
    });

    const first = session.request("term.read", { terminal: "a" });
    const second = session.request("term.read", { terminal: "b" });
    const third = session.request("term.read", { terminal: "c" });
    expect(sent).toHaveLength(3);

    session.receive(messageBytes({ t: "res", id: 1, ok: true, r: {} }));
    session.receive(messageBytes({ t: "res", id: 2, ok: true, r: null }));
    session.receive(messageBytes({ t: "res", id: 3, ok: true }));

    for (const result of await Promise.all([first, second, third])) {
      expect(result.kind).toBe("unknown");
      if (result.kind === "unknown") {
        expect(result.cause).toBe("bad_answer");
        expect(result.message).toBe("the answer does not have the fields of its operation");
      }
    }
  });
});
