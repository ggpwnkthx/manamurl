import { expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import type { TerminalDetails } from "../../shared/link/schemas";
import { newOperationId } from "../../shared/records/identifiers";
import { realEnvironment } from "../../testing/isolation";
import { makeLinkPair } from "../../testing/link-pair";
import { SequenceIdSource } from "../../testing/test-clock";
import { defaultScript, startTestSupervisor } from "../../testing/test-supervisor";
import type { ByteProcess } from "./host-command";
import { TerminalAttachment } from "./terminal-attachment";
import type { TerminalClient } from "./terminal-clients";
import { requestChange, WorkspaceLink } from "./workspace-link";

const INSTANCE = "a".repeat(32);

class SupervisorProcess implements ByteProcess {
  private bytesHandler: ((bytes: Uint8Array) => void) | undefined;
  private endHandler: ((cause: string) => void) | undefined;
  private pending: Uint8Array[] = [];
  private stderr = "";

  constructor(private readonly child: Bun.Subprocess<"pipe", "pipe", "pipe">) {
    void (async () => {
      const errors = this.child.stderr;
      void (async () => {
        for await (const chunk of errors) {
          this.stderr += new TextDecoder().decode(chunk);
        }
      })();
      for await (const chunk of this.child.stdout) {
        const handler = this.bytesHandler;
        if (handler === undefined) {
          this.pending.push(chunk);
        } else {
          handler(chunk);
        }
      }
      const code = await this.child.exited;
      this.endHandler?.(`the test supervisor ended with ${code}: ${this.stderr}`);
    })();
  }

  write(bytes: Uint8Array): void {
    this.child.stdin.write(bytes);
    void this.child.stdin.flush();
  }

  onBytes(run: (bytes: Uint8Array) => void): void {
    this.bytesHandler = run;
    const pending = this.pending;
    this.pending = [];
    for (const chunk of pending) {
      run(chunk);
    }
  }

  onEnd(run: (cause: string) => void): void {
    this.endHandler = run;
  }

  kill(): void {
    this.child.kill();
  }
}

async function waitFor(
  condition: () => Promise<boolean>,
  label: string,
  ms: number,
): Promise<void> {
  const deadline = systemClock.now() + ms;
  for (;;) {
    if (await condition()) {
      return;
    }
    if (systemClock.now() >= deadline) {
      throw new Error(`not done in ${ms} ms: ${label}`);
    }
    await new Promise<void>((resolve) => {
      systemClock.after(5, () => resolve());
    });
  }
}

function waitForStateEvent(
  link: WorkspaceLink,
  matches: (name: string, changes: { set: Record<string, unknown>; removed: string[] }) => boolean,
  label: string,
  ms: number,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let remove = (): void => {};
    const cancel = systemClock.after(ms, () => {
      remove();
      reject(new Error(`not done in ${ms} ms: ${label}`));
    });
    remove = link.onStateEvent((name, changes) => {
      if (matches(name, changes)) {
        cancel();
        remove();
        resolve();
      }
    });
  });
}

function stateEventData(
  terminal: string,
  channel: number,
  revision: number,
): {
  instance: string;
  revision: number;
  changes: { set: Record<string, unknown>; removed: string[] };
} {
  return {
    instance: INSTANCE,
    revision,
    changes: { set: { terminal, channel }, removed: [] },
  };
}

test("LNK-25: a lagged terminal shows a new screen before more output", async () => {
  const supervisor = await startTestSupervisor(
    defaultScript({
      instance: INSTANCE,
      answers: {
        "term.attach": [
          { ok: { cols: 80, rows: 24, screen: "one" } },
          { afterMs: 200, ok: { cols: 80, rows: 24, screen: "two" } },
        ],
        "term.detach": [{ ok: true }],
      },
    }),
  );
  const child = Bun.spawn(supervisor.argv, {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...realEnvironment },
  });
  const supervisorProcess = new SupervisorProcess(child);
  const link = new WorkspaceLink({
    open: () => supervisorProcess,
    clock: systemClock,
  });
  const calls: string[] = [];
  const client: TerminalClient = {
    onScreen(screen: string): void {
      calls.push(`screen:${screen}`);
    },
    onOutput(bytes: Uint8Array): void {
      calls.push(`output:${new TextDecoder().decode(bytes)}`);
    },
    onLinkClosed(): void {
      calls.push("closed");
    },
    onTerminalEnded(): void {},
  };
  const attachment = new TerminalAttachment(link, { id: "term-1", generation: 1 }, client);
  try {
    link.start();
    await waitFor(async () => link.status().state === "open", "the open link", 5000);
    const first = await attachment.attach();
    expect(first.kind).toBe("success");
    expect(calls).toEqual(["screen:one"]);

    await supervisor.send({
      event: "terminal.lagged",
      data: stateEventData("term-1", 1, 1),
    });
    await supervisor.send({ frame: { kind: 1, channel: 1, payload: "old" } });
    await supervisor.send({ frame: { kind: 1, channel: 2, payload: "x" } });

    await waitFor(
      async () => calls.includes("screen:two") && calls.includes("output:x"),
      "the new screen and the later output",
      5000,
    );
    expect(calls).toEqual(["screen:one", "screen:two", "output:x"]);
    await attachment.detach();
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("LNK-25: a failed attach passes no output", async () => {
  const supervisor = await startTestSupervisor(
    defaultScript({
      instance: INSTANCE,
      answers: {
        "term.attach": [
          { ok: { cols: 80, rows: 24, screen: "one" } },
          { error: "x" },
          { ok: { cols: 80, rows: 24, screen: "three" } },
        ],
        "term.detach": [{ ok: true }],
      },
    }),
  );
  const child = Bun.spawn(supervisor.argv, {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...realEnvironment },
  });
  const supervisorProcess = new SupervisorProcess(child);
  const link = new WorkspaceLink({
    open: () => supervisorProcess,
    clock: systemClock,
  });
  const screens: string[] = [];
  let outputs = 0;
  const client: TerminalClient = {
    onScreen(screen: string): void {
      screens.push(screen);
    },
    onOutput(): void {
      outputs += 1;
    },
    onLinkClosed(): void {},
    onTerminalEnded(): void {},
  };
  const attachment = new TerminalAttachment(link, { id: "term-1", generation: 1 }, client);
  try {
    link.start();
    await waitFor(async () => link.status().state === "open", "the open link", 5000);
    const first = await attachment.attach();
    expect(first.kind).toBe("success");
    expect(screens).toEqual(["one"]);

    await supervisor.send({
      event: "terminal.lagged",
      data: stateEventData("term-1", 1, 1),
    });
    await waitFor(
      async () =>
        (await supervisor.received()).filter((request) => request.method === "term.attach")
          .length >= 2,
      "the second attach request",
      5000,
    );
    const secondAttachHandled = waitForStateEvent(
      link,
      (name, changes) => name === "terminal.lagged" && changes.set.terminal === "other",
      "the marker after the failed attach",
      5000,
    );
    await supervisor.send({
      event: "terminal.lagged",
      data: stateEventData("other", 99, 2),
    });
    await secondAttachHandled;
    expect(attachment.isWaiting()).toBe(true);

    await supervisor.send({ frame: { kind: 1, channel: 2, payload: "nope" } });
    const frameHandled = waitForStateEvent(
      link,
      (name, changes) => name === "terminal.lagged" && changes.set.terminal === "other",
      "the marker after the frame",
      5000,
    );
    await supervisor.send({
      event: "terminal.lagged",
      data: stateEventData("other", 99, 3),
    });
    await frameHandled;
    expect(outputs).toBe(0);
    expect(screens).toEqual(["one"]);

    const third = await attachment.attach();
    expect(third.kind).toBe("success");
    expect(screens).toEqual(["one", "three"]);
    expect(outputs).toBe(0);
    expect(attachment.isWaiting()).toBe(false);
    await attachment.detach();
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("LNK-25: a second terminal keeps its output", async () => {
  const pair = await makeLinkPair();
  try {
    const ids = new SequenceIdSource();
    const nextOp = (): string => {
      pair.clock.advance(1);
      return newOperationId(ids, pair.clock);
    };
    const openOne = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "term-1",
        argv: ["sh"],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      nextOp(),
    );
    expect(openOne.kind).toBe("success");
    if (openOne.kind !== "success") {
      return;
    }
    const openTwo = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "term-2",
        argv: ["sh"],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      nextOp(),
    );
    expect(openTwo.kind).toBe("success");
    if (openTwo.kind !== "success") {
      return;
    }
    const firstDetails = openOne.value as TerminalDetails;
    const secondDetails = openTwo.value as TerminalDetails;

    const firstClient: TerminalClient = {
      onScreen(): void {},
      onOutput(): void {},
      onLinkClosed(): void {},
      onTerminalEnded(): void {},
    };
    const output: string[] = [];
    const secondClient: TerminalClient = {
      onScreen(): void {},
      onOutput(bytes: Uint8Array): void {
        output.push(new TextDecoder().decode(bytes));
      },
      onLinkClosed(): void {},
      onTerminalEnded(): void {},
    };
    const first = new TerminalAttachment(
      pair.link,
      { id: "term-1", generation: firstDetails.generation },
      firstClient,
    );
    const second = new TerminalAttachment(
      pair.link,
      { id: "term-2", generation: secondDetails.generation },
      secondClient,
    );
    expect((await first.attach()).kind).toBe("success");
    expect((await second.attach()).kind).toBe("success");

    const typed = await pair.link.request("term.type", {
      terminal: "term-2",
      generation: secondDetails.generation,
      text: "seq 1 100; M=END; echo __$" + "{M}__",
      submit: true,
    });
    expect(typed.kind).toBe("success");

    const session = pair.supervisor.session();
    if (session === undefined) {
      throw new Error("the supervisor has no session");
    }
    session.notify("terminal.lagged", stateEventData("term-1", 1, 1));

    const lines = (): string[] => {
      const text = output.join("");
      return text.split(/\r\n|\n|\r/);
    };
    await waitFor(
      async () => lines().some((line) => line.trim() === "__END__"),
      "the end of seq",
      10000,
    );
    const numbers = lines()
      .map((line) => line.trim())
      .filter((line) => /^[0-9]+$/.test(line))
      .map((line) => Number.parseInt(line, 10));
    expect(numbers).toEqual(Array.from({ length: 100 }, (_, index) => index + 1));
    await first.detach();
    await second.detach();
  } finally {
    await pair.stop();
  }
});
