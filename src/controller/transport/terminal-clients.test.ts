import { expect, test } from "bun:test";
import type { Clock } from "../../shared/clock";
import { encodeFrame, type Frame, FrameReader } from "../../shared/link/frames";
import type { ByteProcess } from "./host-command";
import { WorkspaceLink } from "./workspace-link";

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
  client: { onScreen(): void; onOutput(): void; onLinkClosed(): void };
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
