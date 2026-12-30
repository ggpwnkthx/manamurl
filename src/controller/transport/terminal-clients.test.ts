import { expect, test } from "bun:test";
import { type Clock, systemClock } from "../../shared/clock";
import { encodeFrame, type Frame, FrameReader } from "../../shared/link/frames";
import type { TerminalDetails } from "../../shared/link/schemas";
import { newOperationId } from "../../shared/records/identifiers";
import { realEnvironment } from "../../testing/isolation";
import { makeLinkPair } from "../../testing/link-pair";
import { SequenceIdSource } from "../../testing/test-clock";
import { defaultScript, startTestSupervisor } from "../../testing/test-supervisor";
import type { ByteProcess } from "./host-command";
import type { TerminalClient } from "./terminal-clients";
import { requestChange, WorkspaceLink } from "./workspace-link";

class ManualClock implements Clock {
  private time = 0;
  private nextId = 1;
  private timers: { id: number; at: number; run: () => void }[] = [];

  now(): number {
    return this.time;
  }

  after(ms: number, run: () => void): () => void {
    const id = this.nextId;
    this.nextId += 1;
    this.timers.push({ id, at: this.time + ms, run });
    return () => {
      this.timers = this.timers.filter((timer) => timer.id !== id);
    };
  }

  advance(ms: number): void {
    this.time += ms;
    for (;;) {
      const due = this.timers
        .filter((timer) => timer.at <= this.time)
        .sort((a, b) => a.at - b.at)[0];
      if (due === undefined) {
        return;
      }
      this.timers = this.timers.filter((timer) => timer.id !== due.id);
      due.run();
    }
  }
}

class FakeProcess implements ByteProcess {
  readonly written: Uint8Array[] = [];
  killed = false;
  private bytesHandler: ((bytes: Uint8Array) => void) | undefined;
  private endHandler: ((cause: string) => void) | undefined;

  write(bytes: Uint8Array): void {
    this.written.push(bytes);
  }

  onBytes(run: (bytes: Uint8Array) => void): void {
    this.bytesHandler = run;
  }

  onEnd(run: (cause: string) => void): void {
    this.endHandler = run;
  }

  kill(): void {
    this.killed = true;
  }

  receive(bytes: Uint8Array): void {
    this.bytesHandler?.(bytes);
  }

  end(cause: string): void {
    this.endHandler?.(cause);
  }
}

function makeClient(): {
  client: { onScreen(): void; onOutput(): void; onLinkClosed(): void; onTerminalEnded(): void };
  closed: () => number;
} {
  let closed = 0;
  return {
    client: {
      onScreen(): void {},
      onOutput(): void {},
      onLinkClosed(): void {
        closed += 1;
      },
      onTerminalEnded(): void {},
    },
    closed: () => closed,
  };
}

function startLink(clock: Clock): {
  link: WorkspaceLink;
  processes: FakeProcess[];
  states: string[];
} {
  const processes: FakeProcess[] = [];
  const states: string[] = [];
  const link = new WorkspaceLink({
    open: () => {
      const process = new FakeProcess();
      processes.push(process);
      return process;
    },
    clock,
    onStatus: (status) => {
      states.push(status.state);
    },
  });
  return { link, processes, states };
}

function lastProcess(processes: readonly FakeProcess[]): FakeProcess {
  const process = processes[processes.length - 1];
  if (process === undefined) {
    throw new Error("the link did not start a process");
  }
  return process;
}

function decodeFrames(chunks: readonly Uint8Array[]): Frame[] {
  const total = chunks.reduce((count, chunk) => count + chunk.byteLength, 0);
  const all = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const reader = new FrameReader();
  const result = reader.push(all);
  if (result.kind !== "success") {
    throw new Error("the link wrote a frame that is not valid");
  }
  return result.value;
}

function frameBytes(message: unknown): Uint8Array {
  const payload = new TextEncoder().encode(JSON.stringify(message));
  const encoded = encodeFrame({ kind: 0, channel: 0, payload });
  if (encoded.kind !== "success") {
    throw new Error("the test message is too large");
  }
  return encoded.value;
}

async function answerHello(process: FakeProcess): Promise<void> {
  const decoder = new TextDecoder();
  let helloId: number | undefined;
  for (const frame of decodeFrames(process.written)) {
    if (frame.kind !== 0) {
      continue;
    }
    const message: unknown = JSON.parse(decoder.decode(frame.payload));
    if (typeof message !== "object" || message === null) {
      continue;
    }
    const record = message as Record<string, unknown>;
    if (record.t === "req" && record.m === "hello" && typeof record.id === "number") {
      helloId = record.id;
    }
  }
  if (helloId === undefined) {
    throw new Error("the link did not send a hello request");
  }
  process.receive(
    frameBytes({
      t: "res",
      id: helloId,
      ok: true,
      r: {
        protocol: 1,
        instance: "0123456789abcdef0123456789abcdef",
        revision: 0,
        supports: [],
        needs: [],
      },
    }),
  );
  await Promise.resolve();
}

test("TRN-57: a closed link tells each terminal client", async () => {
  const clock = new ManualClock();
  const { link, processes } = startLink(clock);
  const first = makeClient();
  const second = makeClient();

  link.start();
  await answerHello(lastProcess(processes));
  expect(link.status().state).toBe("open");
  link.terminals.add("term-1", first.client);
  link.terminals.add("term-1", second.client);
  link.close();
  expect(link.status().state).toBe("closed");
  expect(first.closed()).toBe(1);
  expect(second.closed()).toBe(1);

  link.start();
  await answerHello(lastProcess(processes));
  expect(link.status().state).toBe("open");
  lastProcess(processes).end("the process ended");
  expect(link.status().state).toBe("down");

  const third = makeClient();
  const fourth = makeClient();
  link.terminals.add("term-2", third.client);
  link.terminals.add("term-2", fourth.client);
  link.close();
  expect(link.status().state).toBe("closed");
  expect(third.closed()).toBe(1);
  expect(fourth.closed()).toBe(1);
  expect(first.closed()).toBe(1);
  expect(second.closed()).toBe(1);

  link.close();
  expect(third.closed()).toBe(1);
  expect(fourth.closed()).toBe(1);
});

test("TRN-57: a link that only broke tells nothing", async () => {
  const clock = new ManualClock();
  const { link, processes, states } = startLink(clock);
  const client = makeClient();
  link.terminals.add("term-1", client.client);

  link.start();
  await answerHello(lastProcess(processes));
  expect(link.status().state).toBe("open");
  lastProcess(processes).end("the process broke");
  expect(link.status().state).toBe("down");
  clock.advance(500);
  expect(link.status().state).toBe("opening");
  await answerHello(lastProcess(processes));
  expect(link.status().state).toBe("open");
  expect(states).toEqual(["opening", "open", "down", "opening", "open"]);
  expect(client.closed()).toBe(0);

  const removed = makeClient();
  const kept = makeClient();
  const remove = link.terminals.add("term-2", removed.client);
  link.terminals.add("term-2", kept.client);
  remove();
  link.close();
  expect(removed.closed()).toBe(0);
  expect(kept.closed()).toBe(1);
  expect(client.closed()).toBe(1);
});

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

test("CMP-6: the screen comes before the output", async () => {
  const supervisor = await startTestSupervisor(
    defaultScript({
      answers: {
        "term.attach": [
          { afterMs: 200, ok: { cols: 80, rows: 24, screen: "S" } },
          { error: "x" },
          { ok: { cols: 80, rows: 24, screen: "S2" } },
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
  try {
    link.start();
    await waitFor(async () => link.status().state === "open", "the open link", 5000);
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

    const attaching = link.terminals.attach(link, { id: "term-1", generation: 1 }, client);
    await waitFor(
      async () => (await supervisor.received()).some((request) => request.method === "term.attach"),
      "the attach request",
      5000,
    );
    await supervisor.send({ frame: { kind: 1, channel: 1, payload: "x" } });
    const result = await attaching;
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    expect(calls).toEqual(["screen:S", "output:x"]);
    await result.value.detach();

    const refused = await link.terminals.attach(link, { id: "term-1", generation: 1 }, client);
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("refused");
    }

    const again = await link.terminals.attach(link, { id: "term-1", generation: 1 }, client);
    expect(again.kind).toBe("success");
    const requests = (await supervisor.received()).filter(
      (request) => request.method === "term.attach",
    );
    const channels = requests.map((request) => (request.params as { channel: number }).channel);
    expect(channels).toEqual([1, 2, 3]);
    if (again.kind === "success") {
      await again.value.detach();
    }
  } finally {
    link.close();
    await supervisor.stop();
  }
});

test("LNK-20: a client of an old terminal gets no screen of the new one", async () => {
  const pair = await makeLinkPair();
  try {
    const ids = new SequenceIdSource();
    const nextOp = (): string => {
      pair.clock.advance(1);
      return newOperationId(ids, pair.clock);
    };
    const opened = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "shell-1",
        argv: ["sh"],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      nextOp(),
    );
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    const first = opened.value as TerminalDetails;
    expect(first.generation).toBe(1);
    const closed = await requestChange(pair.link, "term.close", { terminal: "shell-1" }, nextOp());
    expect(closed.kind).toBe("success");
    const reopened = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "shell-1",
        argv: ["sh"],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      nextOp(),
    );
    expect(reopened.kind).toBe("success");
    if (reopened.kind !== "success") {
      return;
    }
    const second = reopened.value as TerminalDetails;
    expect(second.generation).toBe(2);
    let screens = 0;
    const client: TerminalClient = {
      onScreen(): void {
        screens += 1;
      },
      onOutput(): void {},
      onLinkClosed(): void {},
      onTerminalEnded(): void {},
    };
    const old = await pair.link.terminals.attach(
      pair.link,
      { id: "shell-1", generation: 1 },
      client,
    );
    expect(old.kind).toBe("failure");
    if (old.kind === "failure") {
      expect(old.message).toContain("old_generation");
    }
    expect(screens).toBe(0);
    const current = await pair.link.terminals.attach(
      pair.link,
      { id: "shell-1", generation: 2 },
      client,
    );
    expect(current.kind).toBe("success");
    expect(screens).toBe(1);
    if (current.kind === "success") {
      await current.value.detach();
    }
  } finally {
    await pair.stop();
  }
});

test("LNK-20: a client that goes away detaches its own terminal", async () => {
  const pair = await makeLinkPair();
  try {
    const ids = new SequenceIdSource();
    const nextOp = (): string => {
      pair.clock.advance(1);
      return newOperationId(ids, pair.clock);
    };
    const opened = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "shell-1",
        argv: ["sh"],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      nextOp(),
    );
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      return;
    }
    const details = opened.value as TerminalDetails;
    const generations = new Map<string, number[]>();
    const decoder = new TextDecoder();
    pair.filter((frame, to) => {
      if (to === "supervisor" && frame.kind === 0) {
        const message = JSON.parse(decoder.decode(frame.payload)) as {
          t?: string;
          m?: string;
          p?: { generation?: number };
        };
        if (
          message.t === "req" &&
          (message.m === "term.attach" || message.m === "term.detach") &&
          message.p?.generation !== undefined
        ) {
          const list = generations.get(message.m) ?? [];
          list.push(message.p.generation);
          generations.set(message.m, list);
        }
      }
      return frame;
    });
    const client: TerminalClient = {
      onScreen(): void {},
      onOutput(): void {},
      onLinkClosed(): void {},
      onTerminalEnded(): void {},
    };
    const attached = await pair.link.terminals.attach(
      pair.link,
      { id: "shell-1", generation: details.generation },
      client,
    );
    expect(attached.kind).toBe("success");
    if (attached.kind !== "success") {
      return;
    }
    await attached.value.detach();
    const attachGenerations = generations.get("term.attach") ?? [];
    const detachGenerations = generations.get("term.detach") ?? [];
    expect(attachGenerations).toEqual([details.generation]);
    expect(detachGenerations).toEqual([details.generation]);
    expect(detachGenerations[0]).toBe(attachGenerations[0]);
  } finally {
    await pair.stop();
  }
});

test("CMP-26: a client gets its terminal back after a new link", async () => {
  const pair = await makeLinkPair();
  const removeFollow = pair.link.terminals.follow(pair.link);
  try {
    const ids = new SequenceIdSource();
    const nextOp = (): string => {
      pair.clock.advance(1);
      return newOperationId(ids, pair.clock);
    };
    const opened = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "keeper",
        argv: ["cat"],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      nextOp(),
    );
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      throw new Error(opened.message);
    }
    const details = opened.value as TerminalDetails;
    const screens: string[] = [];
    const outputs: string[] = [];
    const decoder = new TextDecoder();
    const client: TerminalClient = {
      onScreen(screen: string): void {
        screens.push(screen);
      },
      onOutput(bytes: Uint8Array): void {
        outputs.push(decoder.decode(bytes, { stream: true }));
      },
      onLinkClosed(): void {},
      onTerminalEnded(): void {},
    };
    const attached = await pair.link.terminals.attach(
      pair.link,
      { id: "keeper", generation: details.generation },
      client,
    );
    expect(attached.kind).toBe("success");
    if (attached.kind !== "success") {
      throw new Error(attached.message);
    }
    expect(screens.length).toBe(1);
    pair.breakLink();
    pair.clock.advance(500);
    await waitFor(async () => screens.length >= 2, "the second screen", 5000);
    attached.value.input(new TextEncoder().encode("abc"));
    await waitFor(async () => outputs.join("").includes("abc"), "the output abc", 5000);
  } finally {
    removeFollow();
    await pair.stop();
  }
});

test("CMP-25: a client that goes away does not end the terminal", async () => {
  const pair = await makeLinkPair();
  try {
    const ids = new SequenceIdSource();
    const nextOp = (): string => {
      pair.clock.advance(1);
      return newOperationId(ids, pair.clock);
    };
    const opened = await requestChange(
      pair.link,
      "term.open",
      {
        terminal: "shell-1",
        argv: ["cat"],
        env: {},
        cwd: pair.runDirectory,
        cols: 80,
        rows: 24,
      },
      nextOp(),
    );
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      throw new Error(opened.message);
    }
    const details = opened.value as TerminalDetails;
    let detaches = 0;
    let closes = 0;
    const decoder = new TextDecoder();
    pair.filter((frame, to) => {
      if (to === "supervisor" && frame.kind === 0) {
        const message = JSON.parse(decoder.decode(frame.payload)) as { t?: string; m?: string };
        if (message.t === "req" && message.m === "term.detach") {
          detaches += 1;
        }
        if (message.t === "req" && message.m === "term.close") {
          closes += 1;
        }
      }
      return frame;
    });
    const client: TerminalClient = {
      onScreen(): void {},
      onOutput(): void {},
      onLinkClosed(): void {},
      onTerminalEnded(): void {},
    };
    const attached = await pair.link.terminals.attach(
      pair.link,
      { id: "shell-1", generation: details.generation },
      client,
    );
    expect(attached.kind).toBe("success");
    if (attached.kind !== "success") {
      throw new Error(attached.message);
    }
    await attached.value.detach();
    expect(detaches).toBeGreaterThanOrEqual(1);
    expect(closes).toBe(0);

    let secondScreens = 0;
    const secondClient: TerminalClient = {
      onScreen(): void {
        secondScreens += 1;
      },
      onOutput(): void {},
      onLinkClosed(): void {},
      onTerminalEnded(): void {},
    };
    const second = await pair.link.terminals.attach(
      pair.link,
      { id: "shell-1", generation: details.generation },
      secondClient,
    );
    expect(second.kind).toBe("success");
    if (second.kind !== "success") {
      throw new Error(second.message);
    }
    expect(secondScreens).toBe(1);
    const state = await pair.link.request("term.state", { terminal: "shell-1" });
    expect(state.kind).toBe("success");
    if (state.kind === "success") {
      expect(state.value).toMatchObject({ state: "running" });
    }
    await second.value.detach();
  } finally {
    await pair.stop();
  }
});
