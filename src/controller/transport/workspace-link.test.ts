import { expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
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
