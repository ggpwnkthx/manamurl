import { describe, expect, test } from "bun:test";
import { systemClock } from "../shared/clock";
import type { Frame } from "../shared/link/frames";
import { LinkSession, type RequestReason } from "../shared/link/session";
import type { Outcome } from "../shared/outcome";
import { realEnvironment } from "./isolation";
import {
  defaultScript,
  type ScriptedAnswer,
  startTestSupervisor,
  type TestSupervisor,
} from "./test-supervisor";

type Capture = {
  drops: string[];
  events: Array<{ name: string; data: unknown }>;
  data: Frame[];
};

type ChildContext = {
  child: Bun.Subprocess<"pipe", "pipe", "pipe">;
  session: LinkSession;
  capture: Capture;
  stderr: () => Promise<string>;
};

function spawnSupervisor(
  supervisor: TestSupervisor,
  hooks?: {
    onEvent?: (name: string, data: unknown) => void;
    onData?: (frame: Frame) => void;
  },
): ChildContext {
  const child = Bun.spawn(supervisor.argv, {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...realEnvironment },
  });
  const capture: Capture = { drops: [], events: [], data: [] };
  const session = new LinkSession({
    side: "controller",
    send(bytes) {
      child.stdin.write(bytes);
    },
    drop(cause) {
      capture.drops.push(cause);
    },
    clock: systemClock,
    handlers: {},
    onEvent(name, data) {
      capture.events.push({ name, data });
      hooks?.onEvent?.(name, data);
    },
    onData(frame) {
      capture.data.push(frame);
      hooks?.onData?.(frame);
    },
  });
  const stderr = new Response(child.stderr).text();
  void (async () => {
    const reader = child.stdout.getReader();
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) {
        break;
      }
      session.receive(chunk.value);
    }
    session.close();
  })();
  return { child, session, capture, stderr: () => stderr };
}

async function guarded<T>(
  operation: Promise<T>,
  child: Bun.Subprocess<"pipe", "pipe", "pipe">,
  stderr: Promise<string>,
): Promise<T> {
  return await Promise.race([
    operation,
    child.exited.then(async (code) => {
      throw new Error(`the test supervisor ended with code ${code}: ${await stderr}`);
    }),
  ]);
}

async function waitForAnswers(supervisor: TestSupervisor): Promise<unknown[]> {
  for (let attempt = 0; attempt < 400; attempt++) {
    const answers = await supervisor.answers();
    if (answers.length > 0) {
      return answers;
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("the test supervisor did not record an answer");
}

async function withOneAnswer(
  answer: ScriptedAnswer,
  run: (context: ChildContext & { supervisor: TestSupervisor }) => Promise<void>,
): Promise<void> {
  const supervisor = await startTestSupervisor(defaultScript({ answers: { ping: [answer] } }));
  const context = spawnSupervisor(supervisor);
  try {
    await run({ ...context, supervisor });
  } finally {
    context.session.close();
    await supervisor.stop();
  }
}

describe("the test supervisor", () => {
  test("the test supervisor answers hello and ping", async () => {
    const supervisor = await startTestSupervisor(defaultScript());
    const context = spawnSupervisor(supervisor);
    try {
      const hello = await guarded(
        context.session.request("hello", { protocols: [1], supports: [], needs: [] }),
        context.child,
        context.stderr(),
      );
      expect(hello.kind).toBe("success");
      if (hello.kind === "success") {
        expect((hello.value as { instance: string }).instance).toBe("a".repeat(32));
      }

      const ping = await guarded(
        context.session.request("ping", {}),
        context.child,
        context.stderr(),
      );
      expect(ping).toEqual({ kind: "success", value: "pong" });

      const received = await supervisor.received();
      expect(received.map((entry) => entry.method)).toEqual(["hello", "ping"]);
      expect(received.map((entry) => entry.id)).toEqual([1, 2]);
    } finally {
      context.session.close();
      await supervisor.stop();
    }
  });

  test("the test supervisor gives each kind of answer", async () => {
    await withOneAnswer({ ok: "pong" }, async (context) => {
      const result = await guarded(
        context.session.request("ping", {}),
        context.child,
        context.stderr(),
      );
      expect(result).toEqual({ kind: "success", value: "pong" });
    });

    await withOneAnswer({ error: "x" }, async (context) => {
      const result: Outcome<unknown, RequestReason> = await guarded(
        context.session.request("ping", {}),
        context.child,
        context.stderr(),
      );
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("refused");
        expect(result.message).toBe("x");
      }
    });

    await withOneAnswer({ silent: true }, async (context) => {
      const result = await guarded(
        context.session.request("ping", {}, 200),
        context.child,
        context.stderr(),
      );
      expect(result.kind).toBe("unknown");
      if (result.kind === "unknown") {
        expect(result.cause).toBe("timeout");
      }
    });

    await withOneAnswer({ afterMs: 100, ok: "pong" }, async (context) => {
      const result = await guarded(
        context.session.request("ping", {}),
        context.child,
        context.stderr(),
      );
      expect(result).toEqual({ kind: "success", value: "pong" });
    });

    await withOneAnswer({ raw: "00000004" }, async (context) => {
      const result = await guarded(
        context.session.request("ping", {}),
        context.child,
        context.stderr(),
      );
      expect(context.capture.drops).toContain("bad_length");
      expect(result.kind).toBe("unknown");
    });

    await withOneAnswer({ exit: 3 }, async (context) => {
      const pending = context.session.request("ping", {});
      const code = await context.child.exited;
      expect(code).toBe(3);
      const result = await pending;
      expect(result.kind).toBe("unknown");
    });
  });

  test("the test supervisor sends requests and events", async () => {
    const supervisor = await startTestSupervisor(
      defaultScript({
        onStart: [
          {
            event: "ports",
            data: {
              instance: "a".repeat(32),
              revision: 1,
              changes: { set: {}, removed: [] },
            },
          },
          { request: "device.open", params: { device: "serial" } },
        ],
      }),
    );
    let eventArrived: (() => void) | undefined;
    const eventPromise = new Promise<void>((resolve) => {
      eventArrived = resolve;
    });
    let dataArrived: (() => void) | undefined;
    const dataPromise = new Promise<void>((resolve) => {
      dataArrived = resolve;
    });
    const context = spawnSupervisor(supervisor, {
      onEvent() {
        eventArrived?.();
      },
      onData() {
        dataArrived?.();
      },
    });
    try {
      const hello = await guarded(
        context.session.request("hello", { protocols: [1], supports: [], needs: [] }),
        context.child,
        context.stderr(),
      );
      expect(hello.kind).toBe("success");

      await guarded(eventPromise, context.child, context.stderr());
      expect(context.capture.events[0]?.name).toBe("ports");

      await supervisor.send({
        frame: {
          kind: 1,
          channel: 3,
          payload: "ok",
        },
      });
      await guarded(dataPromise, context.child, context.stderr());
      expect(context.capture.data).toHaveLength(1);
      const frame = context.capture.data[0];
      expect(frame?.kind).toBe(1);
      expect(frame?.channel).toBe(3);
      expect(new TextDecoder().decode(frame?.payload)).toBe("ok");

      const answers = await waitForAnswers(supervisor);
      expect(answers).toHaveLength(1);
      expect((answers[0] as { ok?: boolean }).ok).toBe(false);
    } finally {
      context.session.close();
      await supervisor.stop();
    }
  });
});
