import { expect, test } from "bun:test";
import { realEnvironment } from "../../testing/isolation";
import { makeLinkPair } from "../../testing/link-pair";
import { TestClock } from "../../testing/test-clock";
import { defaultScript, startTestSupervisor } from "../../testing/test-supervisor";
import { openHostStream } from "./host-command";
import { type LinkStatus, WorkspaceLink } from "./workspace-link";
import { WorkspaceStatus } from "./workspace-status";

test("LNK-24: a repeated event has one effect", async () => {
  const pair = await makeLinkPair();
  let applied = 0;
  const first = new Promise<void>((resolve) => {
    pair.link.onStateEvent(() => {
      applied += 1;
      resolve();
    });
  });
  try {
    const session = pair.supervisor.session();
    if (session === undefined) {
      throw new Error("the supervisor has no session");
    }
    const event = {
      instance: pair.supervisor.instance,
      revision: 1,
      changes: { set: { "8080": true }, removed: [] },
    };
    session.notify("ports", event);
    await first;
    session.notify("ports", event);
    const answer = await pair.link.request("ping", {});
    expect(answer).toEqual({ kind: "success", value: "pong" });
    expect(applied).toBe(1);
    expect(pair.link.status().state).toBe("open");
  } finally {
    await pair.stop();
  }
});

test("LNK-24: a gap opens a new link with a new baseline", async () => {
  const pair = await makeLinkPair();
  const status = new WorkspaceStatus();
  let markDown: (value: LinkStatus) => void = () => {};
  const down = new Promise<LinkStatus>((resolve) => {
    markDown = resolve;
  });
  let markReopened: () => void = () => {};
  const reopened = new Promise<void>((resolve) => {
    markReopened = resolve;
  });
  pair.link.onStatusChange((value) => {
    if (value.state === "down") {
      markDown(value);
    } else if (value.state === "open") {
      markReopened();
    }
  });
  const decoder = new TextDecoder();
  pair.filter((frame, to) => {
    if (to !== "controller" || frame.kind !== 0) {
      return frame;
    }
    try {
      const message = JSON.parse(decoder.decode(frame.payload)) as {
        t?: unknown;
        e?: unknown;
        d?: { revision?: unknown };
      };
      if (message.t === "evt" && message.e === "terminals" && message.d?.revision === 2) {
        return undefined;
      }
    } catch (error) {
      void error;
      return frame;
    }
    return frame;
  });
  try {
    const hello = pair.link.status().hello;
    if (hello === undefined) {
      throw new Error("the open link has no hello answer");
    }
    status.baseline(hello);
    pair.link.onStateEvent((name, changes) => {
      status.apply(name, changes);
    });
    let markFirstApplied: () => void = () => {};
    const firstApplied = new Promise<void>((resolve) => {
      markFirstApplied = resolve;
    });
    pair.link.onStateEvent((name, changes) => {
      if (name === "terminals" && Object.hasOwn(changes.set, "rev1")) {
        markFirstApplied();
      }
    });
    const session = pair.supervisor.session();
    if (session === undefined) {
      throw new Error("the supervisor has no session");
    }
    const first = {
      terminal: "rev1",
      generation: 1,
      cols: 80,
      rows: 24,
      state: "running",
      exitCode: null,
    };
    const second = {
      terminal: "rev2",
      generation: 1,
      cols: 80,
      rows: 24,
      state: "running" as const,
      exitCode: null,
    };
    session.notify("terminals", {
      instance: pair.supervisor.instance,
      revision: 1,
      changes: { set: { rev1: first }, removed: [] },
    });
    await firstApplied;
    session.notify("terminals", {
      instance: pair.supervisor.instance,
      revision: 2,
      changes: { set: { rev2: second }, removed: [] },
    });
    session.notify("terminals", {
      instance: pair.supervisor.instance,
      revision: 3,
      changes: { set: {}, removed: [] },
    });
    const downStatus = await down;
    expect(downStatus.state).toBe("down");
    expect(downStatus.cause).toBe("missed_event");
    pair.clock.advance(500);
    await reopened;
    const newHello = pair.link.status().hello;
    if (newHello === undefined) {
      throw new Error("the new link has no hello answer");
    }
    status.baseline({ ...newHello, revision: 2, terminals: [second] });
    expect(status.terminals().get("rev2")).toEqual(second);
    expect(status.view()?.revision).toBe(2);
  } finally {
    await pair.stop();
  }
});

test("LNK-24: an event of an earlier instance has no effect", async () => {
  const instance = "a".repeat(32);
  const supervisor = await startTestSupervisor(
    defaultScript({
      answers: {
        hello: [
          {
            ok: {
              protocol: 1,
              instance,
              revision: 2,
              supports: [],
              needs: [],
            },
          },
        ],
      },
    }),
  );
  let markOpen: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    markOpen = resolve;
  });
  let applied = 0;
  let dependencyEvents = 0;
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: { ...realEnvironment } }, supervisor.argv),
    clock: new TestClock(0),
    onStatus(status) {
      if (status.state === "open") {
        markOpen();
      }
    },
    onEvent() {
      dependencyEvents += 1;
    },
  });
  link.onStateEvent(() => {
    applied += 1;
  });
  try {
    link.start();
    await opened;
    await supervisor.send({
      event: "ports",
      data: {
        instance,
        revision: 1,
        changes: { set: { "8080": true }, removed: [] },
      },
    });
    await supervisor.send({
      event: "ports",
      data: {
        instance: "b".repeat(32),
        revision: 9,
        changes: { set: { "8080": true }, removed: [] },
      },
    });
    const answer = await link.request("ping", {});
    expect(answer).toEqual({ kind: "success", value: "pong" });
    expect(applied).toBe(0);
    expect(dependencyEvents).toBe(0);
    expect(link.status().state).toBe("open");
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("LNK-24: data that is not an event counts as a gap", async () => {
  const pair = await makeLinkPair();
  let markDown: (value: LinkStatus) => void = () => {};
  const down = new Promise<LinkStatus>((resolve) => {
    markDown = resolve;
  });
  pair.link.onStatusChange((value) => {
    if (value.state === "down") {
      markDown(value);
    }
  });
  try {
    const session = pair.supervisor.session();
    if (session === undefined) {
      throw new Error("the supervisor has no session");
    }
    session.notify("ports", { revision: "x" });
    const status = await down;
    expect(status.state).toBe("down");
    expect(status.cause).toBe("missed_event");
  } finally {
    await pair.stop();
  }

  const zero = await makeLinkPair();
  let markZeroDown: (value: LinkStatus) => void = () => {};
  const zeroDown = new Promise<LinkStatus>((resolve) => {
    markZeroDown = resolve;
  });
  zero.link.onStatusChange((value) => {
    if (value.state === "down") {
      markZeroDown(value);
    }
  });
  try {
    const session = zero.supervisor.session();
    if (session === undefined) {
      throw new Error("the supervisor has no session");
    }
    session.notify("ports", {
      instance: zero.supervisor.instance,
      revision: 0,
      changes: { set: { "8080": true }, removed: [] },
    });
    const status = await zeroDown;
    expect(status.state).toBe("down");
    expect(status.cause).toBe("missed_event");
  } finally {
    await zero.stop();
  }
});
