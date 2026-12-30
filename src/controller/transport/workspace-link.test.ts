import { expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import { LINK_CATALOG } from "../../shared/link/catalog";
import {
  LINK_REFUSED_TEXT,
  type ProtocolRules,
  type ProtocolSupport,
} from "../../shared/link/protocol";
import { realEnvironment } from "../../testing/isolation";
import { TestClock } from "../../testing/test-clock";
import {
  defaultScript,
  startTestSupervisor,
  type TestSupervisor,
} from "../../testing/test-supervisor";
import { openHostStream } from "./host-command";
import { type LinkStatus, WorkspaceLink } from "./workspace-link";

const HELLO_ANSWER = {
  protocol: 1,
  instance: "a".repeat(32),
  revision: 0,
  supports: [],
  needs: [],
};

const ALL_METHODS = Object.keys(LINK_CATALOG);

function protocolRules(version: number, change: Partial<ProtocolRules> = {}): ProtocolRules {
  return {
    version,
    methods: ALL_METHODS,
    encodeRequest: (_method, params) => params,
    decodeAnswer: (_method, value) => value,
    ...change,
  };
}

function protocolSupport(
  newest: ProtocolRules,
  previous: ProtocolRules | undefined,
): ProtocolSupport {
  return { newest, previous };
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cancel = systemClock.after(ms, () => {
      reject(new Error(`${label} did not finish in ${ms} ms`));
    });
    promise.then(
      (value) => {
        cancel();
        resolve(value);
      },
      (error: unknown) => {
        cancel();
        reject(error);
      },
    );
  });
}

async function waitForReceived(
  supervisor: TestSupervisor,
  count: number,
): Promise<{ method: string; id: number; params: unknown }[]> {
  const deadline = systemClock.now() + 5000;
  for (;;) {
    const received = await supervisor.received();
    if (received.length >= count) {
      return received;
    }
    if (systemClock.now() >= deadline) {
      throw new Error("the test supervisor did not receive the request");
    }
    await new Promise<void>((resolve) => {
      systemClock.after(5, () => resolve());
    });
  }
}

async function flushMicrotasks(): Promise<void> {
  for (let index = 0; index < 10; index++) {
    await Promise.resolve();
  }
}

test("LNK-10: no request goes out before hello is complete", async () => {
  const supervisor = await startTestSupervisor(
    defaultScript({ answers: { hello: [{ afterMs: 300, ok: HELLO_ANSWER }] } }),
  );
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv),
    clock: new TestClock(0),
  });
  try {
    link.start();
    const before = await waitForReceived(supervisor, 1);
    expect(before.map((entry) => entry.method)).toEqual(["hello"]);

    let settled = false;
    const ping = link.request("ping", {});
    void ping.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    expect((await supervisor.received()).map((entry) => entry.method)).toEqual(["hello"]);

    const result = await withTimeout(ping, 5000, "the ping request");
    expect(result).toEqual({ kind: "success", value: "pong" });
    expect(settled).toBe(true);
    expect((await supervisor.received()).map((entry) => entry.method)).toEqual(["hello", "ping"]);
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("TRN-31: no answer to hello ends the process after 30 seconds", async () => {
  const clock = new TestClock(0);
  const silentSupervisor = await startTestSupervisor(
    defaultScript({ answers: { hello: [{ silent: true }] } }),
  );
  let kills = 0;
  const link = new WorkspaceLink({
    open: () => {
      const inner = openHostStream({ kind: "local", env: realEnvironment }, silentSupervisor.argv);
      return {
        write(bytes: Uint8Array): void {
          inner.write(bytes);
        },
        onBytes(run: (bytes: Uint8Array) => void): void {
          inner.onBytes(run);
        },
        onEnd(run: (cause: string) => void): void {
          inner.onEnd(run);
        },
        kill(): void {
          kills += 1;
          inner.kill();
        },
      };
    },
    clock,
  });
  try {
    link.start();
    clock.advance(29999);
    await flushMicrotasks();
    expect(link.status().state).toBe("opening");
    clock.advance(1);
    await flushMicrotasks();
    expect(link.status().state).toBe("down");
    expect(kills).toBe(1);
  } finally {
    link.close();
    await silentSupervisor.stop();
  }

  const errorSupervisor = await startTestSupervisor(
    defaultScript({ answers: { hello: [{ error: "x" }] } }),
  );
  let resolveDown!: (status: LinkStatus) => void;
  const down = new Promise<LinkStatus>((resolve) => {
    resolveDown = resolve;
  });
  const errorLink = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, errorSupervisor.argv),
    clock: new TestClock(0),
    onStatus(status) {
      if (status.state === "down") {
        resolveDown(status);
      }
    },
  });
  try {
    errorLink.start();
    const status = await withTimeout(down, 5000, "the refused hello");
    expect(status.state).toBe("down");
    expect(status.cause).toBe("x");
  } finally {
    errorLink.close();
    await errorSupervisor.stop();
  }
});

test("TRN-30 LNK-39: supervisors of other versions are refused", async () => {
  const support = protocolSupport(protocolRules(3), protocolRules(2));
  for (const version of [1, 4]) {
    const supervisor = await startTestSupervisor(defaultScript({ protocol: version }));
    const clock = new TestClock(0);
    let openCalls = 0;
    const statuses: LinkStatus[] = [];
    let resolveRefused!: (status: LinkStatus) => void;
    const refused = new Promise<LinkStatus>((resolve) => {
      resolveRefused = resolve;
    });
    const link = new WorkspaceLink({
      open: () => {
        openCalls += 1;
        return openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv);
      },
      clock,
      protocol: support,
      onStatus(status) {
        statuses.push(status);
        if (status.state === "refused") {
          resolveRefused(status);
        }
      },
    });
    try {
      link.start();
      const status = await withTimeout(refused, 5000, `the refused link of version ${version}`);
      expect(status.state).toBe("refused");
      expect(status.cause).toBe(LINK_REFUSED_TEXT);
      clock.advance(300000);
      await flushMicrotasks();
      expect(openCalls).toBe(1);
      expect(statuses.filter((entry) => entry.state === "refused")).toHaveLength(1);
      const received = await supervisor.received();
      expect(received).toHaveLength(1);
      expect(received[0]?.method).toBe("hello");
      expect(received[0]?.params).toMatchObject({ protocols: [3, 2] });
    } finally {
      link.close();
      await supervisor.stop();
    }
  }
});

test("TRN-64 LNK-38: the newest and the previous version work", async () => {
  const older = protocolRules(2, {
    decodeAnswer: (method, value) => (method === "ping" && value === "old" ? "pong" : value),
  });
  const support = protocolSupport(protocolRules(3), older);

  for (const version of [3, 2]) {
    const supervisor = await startTestSupervisor(defaultScript({ protocol: version }));
    const link = new WorkspaceLink({
      open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv),
      clock: new TestClock(0),
      protocol: support,
    });
    try {
      link.start();
      const result = await withTimeout(
        link.request("ping", {}),
        5000,
        `the ping of version ${version}`,
      );
      expect(result).toEqual({ kind: "success", value: "pong" });
    } finally {
      link.close();
      await supervisor.stop();
    }
  }

  const oldSupervisor = await startTestSupervisor(
    defaultScript({ protocol: 2, answers: { ping: [{ ok: "old" }] } }),
  );
  const oldLink = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, oldSupervisor.argv),
    clock: new TestClock(0),
    protocol: support,
  });
  try {
    oldLink.start();
    const result = await withTimeout(oldLink.request("ping", {}), 5000, "the old ping");
    expect(result).toEqual({ kind: "success", value: "pong" });
  } finally {
    oldLink.close();
    await oldSupervisor.stop();
  }
});

test("LNK-40: only messages and fields of the older version go out", async () => {
  const older = protocolRules(2, {
    methods: ALL_METHODS.filter((method) => method !== "term.close"),
    encodeRequest: (method, params) => {
      if (method !== "term.read" || typeof params !== "object" || params === null) {
        return params;
      }
      const record = params as Record<string, unknown>;
      const { lines: _lines, ...rest } = record;
      return rest;
    },
  });
  const support = protocolSupport(protocolRules(3), older);
  const supervisor = await startTestSupervisor(
    defaultScript({
      protocol: 2,
      answers: { "term.read": [{ ok: { lines: [], cut: false } }] },
    }),
  );
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv),
    clock: new TestClock(0),
    protocol: support,
  });
  try {
    link.start();
    const read = await withTimeout(
      link.request("term.read", { terminal: "shell-1", lines: 10 }),
      5000,
      "the term.read request",
    );
    expect(read).toEqual({ kind: "success", value: { lines: [], cut: false } });
    const close = await withTimeout(
      link.request("term.close", { terminal: "shell-1" }),
      5000,
      "the term.close request",
    );
    expect(close.kind).toBe("failure");
    if (close.kind === "failure") {
      expect(close.reason).toBe("not_in_protocol");
    }
    const received = await supervisor.received();
    expect(received.map((entry) => entry.method)).toEqual(["hello", "term.read"]);
    const termRead = received.find((entry) => entry.method === "term.read");
    expect(termRead?.params).toEqual({ terminal: "shell-1" });
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("CMP-18: only the controller starts the link", async () => {
  let openCalls = 0;
  const unopened = new WorkspaceLink({
    open: () => {
      openCalls += 1;
      throw new Error("open must not be called before start");
    },
    clock: new TestClock(0),
  });
  const beforeStart = await unopened.request("ping", {});
  expect(beforeStart.kind).toBe("unknown");
  if (beforeStart.kind === "unknown") {
    expect(beforeStart.cause).toBe("connection_lost");
    expect(beforeStart.message).toBe("the link is not open");
  }
  expect(openCalls).toBe(0);

  const supervisor = await startTestSupervisor(defaultScript({ answers: { ping: [{ exit: 3 }] } }));
  let resolveDown!: (status: LinkStatus) => void;
  const down = new Promise<LinkStatus>((resolve) => {
    resolveDown = resolve;
  });
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv),
    clock: new TestClock(0),
    onStatus(status) {
      if (status.state === "down") {
        resolveDown(status);
      }
    },
  });
  try {
    link.start();
    const ping = link.request("ping", {});
    const status = await withTimeout(down, 5000, "the end of the link");
    expect(status.state).toBe("down");
    expect(status.cause?.startsWith("exit code 3")).toBe(true);
    const result = await ping;
    expect(result.kind).toBe("unknown");
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("LNK-37: hello has the lists of the two ends", async () => {
  const supervisor = await startTestSupervisor(defaultScript({ supports: ["file.version"] }));
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv),
    clock: new TestClock(0),
    functions: { supports: ["devices"], needs: [] },
  });
  try {
    link.start();
    const pong = await withTimeout(link.request("ping", {}), 5000, "the hello of the link");
    expect(pong).toEqual({ kind: "success", value: "pong" });
    const received = await supervisor.received();
    const hello = received.find((entry) => entry.method === "hello");
    expect(hello?.params).toMatchObject({ supports: ["devices"], needs: [] });
    expect(link.status().hello?.supports).toEqual(["file.version"]);
    const put = await withTimeout(link.request("devices.put", {}), 5000, "the devices.put request");
    expect(put.kind).toBe("failure");
    if (put.kind === "failure") {
      expect(put.reason).toBe("function_absent");
    }
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("LNK-37: a function that one end needs and the other lacks refuses the link", async () => {
  const supervisorNeeds = await startTestSupervisor(defaultScript({ needs: ["devices"] }));
  let resolveSupervisorRefused!: (status: LinkStatus) => void;
  const supervisorRefused = new Promise<LinkStatus>((resolve) => {
    resolveSupervisorRefused = resolve;
  });
  const supervisorLink = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisorNeeds.argv),
    clock: new TestClock(0),
    onStatus(status) {
      if (status.state === "refused") {
        resolveSupervisorRefused(status);
      }
    },
  });
  try {
    supervisorLink.start();
    const status = await withTimeout(supervisorRefused, 5000, "the refused link of the supervisor");
    expect(status.state).toBe("refused");
    expect(status.cause).toContain("devices");
    expect((await supervisorNeeds.received()).map((entry) => entry.method)).toEqual(["hello"]);
  } finally {
    supervisorLink.close();
    await supervisorNeeds.stop();
  }

  const controllerNeeds = await startTestSupervisor(defaultScript());
  let resolveControllerRefused!: (status: LinkStatus) => void;
  const controllerRefused = new Promise<LinkStatus>((resolve) => {
    resolveControllerRefused = resolve;
  });
  const controllerLink = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, controllerNeeds.argv),
    clock: new TestClock(0),
    functions: { supports: [], needs: ["file.version"] },
    onStatus(status) {
      if (status.state === "refused") {
        resolveControllerRefused(status);
      }
    },
  });
  try {
    controllerLink.start();
    const status = await withTimeout(controllerRefused, 5000, "the refused link of the controller");
    expect(status.state).toBe("refused");
    expect(status.cause).toBe(LINK_REFUSED_TEXT);
    expect((await controllerNeeds.received()).map((entry) => entry.method)).toEqual(["hello"]);
  } finally {
    controllerLink.close();
    await controllerNeeds.stop();
  }

  const dirtyName = `\u001b[31m${"a".repeat(70)}`;
  const dirtySupervisor = await startTestSupervisor(defaultScript({ needs: [dirtyName] }));
  let resolveDirtyRefused!: (status: LinkStatus) => void;
  const dirtyRefused = new Promise<LinkStatus>((resolve) => {
    resolveDirtyRefused = resolve;
  });
  const dirtyLink = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, dirtySupervisor.argv),
    clock: new TestClock(0),
    onStatus(status) {
      if (status.state === "refused") {
        resolveDirtyRefused(status);
      }
    },
  });
  try {
    dirtyLink.start();
    const status = await withTimeout(dirtyRefused, 5000, "the refused link of the dirty name");
    expect(status.state).toBe("refused");
    const cause = status.cause ?? "";
    expect([...cause].every((character) => character.charCodeAt(0) >= 0x20)).toBe(true);
    const prefix = "The supervisor needs the function ";
    const suffix = ". Install the newest version of Manamurl.";
    expect(cause.startsWith(prefix)).toBe(true);
    expect(cause.endsWith(suffix)).toBe(true);
    const shown = cause.slice(prefix.length, cause.length - suffix.length);
    expect(shown.length).toBeLessThanOrEqual(64);
    expect(shown).toBe(`[31m${"a".repeat(60)}`);
  } finally {
    dirtyLink.close();
    await dirtySupervisor.stop();
  }
});

test("TRN-32 TRN-33: ping each 30 seconds, and the end 20 seconds after no answer", async () => {
  const clock = new TestClock(0);
  const supervisor = await startTestSupervisor(
    defaultScript({
      answers: {
        ping: [{ ok: "pong" }, { ok: "pong" }, { silent: true }],
      },
    }),
  );
  let resolveSync: (() => void) | undefined;
  let resolveOpen!: (status: LinkStatus) => void;
  const opened = new Promise<LinkStatus>((resolve) => {
    resolveOpen = resolve;
  });
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv),
    clock,
    onStatus(status) {
      if (status.state === "open") {
        resolveOpen(status);
      }
    },
    onEvent(name) {
      if (name === "terminals" && resolveSync !== undefined) {
        const run = resolveSync;
        resolveSync = undefined;
        run();
      }
    },
  });
  let syncRevision = 0;
  const sync = async (): Promise<void> => {
    syncRevision += 1;
    const done = new Promise<void>((resolve) => {
      resolveSync = resolve;
    });
    await supervisor.send({
      event: "terminals",
      data: {
        instance: "a".repeat(32),
        revision: syncRevision,
        changes: { set: {}, removed: [] },
      },
    });
    await withTimeout(done, 5000, "the sync event");
    await flushMicrotasks();
  };
  const pingCount = async (): Promise<number> =>
    (await supervisor.received()).filter((entry) => entry.method === "ping").length;
  try {
    link.start();
    await withTimeout(opened, 5000, "the open link");
    clock.advance(30000);
    await waitForReceived(supervisor, 2);
    expect(await pingCount()).toBe(1);
    await sync();
    clock.advance(30000);
    await waitForReceived(supervisor, 3);
    expect(await pingCount()).toBe(2);
    await sync();
    clock.advance(30000);
    await waitForReceived(supervisor, 4);
    expect(await pingCount()).toBe(3);
    clock.advance(19999);
    await flushMicrotasks();
    expect(link.status().state).toBe("open");
    clock.advance(1);
    await flushMicrotasks();
    expect(link.status().state).toBe("down");
    expect(link.status().cause).toBe("no answer to ping");
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("TRN-34 TRN-35: the pauses double up to 30 seconds", async () => {
  const clock = new TestClock(0);
  const openTimes: number[] = [];
  const link = new WorkspaceLink({
    clock,
    open: () => {
      openTimes.push(clock.now());
      return {
        write(): void {},
        onBytes(): void {},
        onEnd(run) {
          run("ended");
        },
        kill(): void {},
      };
    },
  });
  try {
    link.start();
    clock.advance(91500);
    expect(openTimes).toHaveLength(9);
    const pauses: number[] = [];
    for (let index = 1; index < openTimes.length; index++) {
      const current = openTimes[index];
      const previous = openTimes[index - 1];
      if (current !== undefined && previous !== undefined) {
        pauses.push(current - previous);
      }
    }
    expect(pauses).toEqual([500, 1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    link.close();
    clock.advance(600000);
    expect(openTimes).toHaveLength(9);
  } finally {
    link.close();
  }
});

test("TRN-56: a good hello starts with 500 ms again", async () => {
  const clock = new TestClock(0);
  const supervisor = await startTestSupervisor(defaultScript());
  const openTimes: number[] = [];
  let armed = false;
  let resolveOpen!: (status: LinkStatus) => void;
  const opened = new Promise<LinkStatus>((resolve) => {
    resolveOpen = resolve;
  });
  let resolveDown!: (status: LinkStatus) => void;
  const down = new Promise<LinkStatus>((resolve) => {
    resolveDown = resolve;
  });
  const link = new WorkspaceLink({
    clock,
    open: () => {
      openTimes.push(clock.now());
      if (openTimes.length === 5) {
        return openHostStream({ kind: "local", env: realEnvironment }, supervisor.argv);
      }
      return {
        write(): void {},
        onBytes(): void {},
        onEnd(run) {
          run("ended");
        },
        kill(): void {},
      };
    },
    onStatus(status) {
      if (status.state === "open") {
        resolveOpen(status);
      }
      if (armed && status.state === "down") {
        resolveDown(status);
      }
    },
  });
  try {
    link.start();
    clock.advance(7500);
    expect(openTimes).toEqual([0, 500, 1500, 3500, 7500]);
    await withTimeout(opened, 5000, "the good hello");
    armed = true;
    await supervisor.stop();
    await withTimeout(down, 5000, "the end after the good hello");
    const endedAt = clock.now();
    clock.advance(499);
    expect(openTimes).toHaveLength(5);
    clock.advance(1);
    expect(openTimes).toHaveLength(6);
    expect(openTimes[5]).toBe(endedAt + 500);
  } finally {
    link.close();
    await supervisor.stop();
  }
});
