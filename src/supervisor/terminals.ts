import { SerializeAddon } from "@xterm/addon-serialize";
import { Terminal as HeadlessTerminal } from "@xterm/headless";
import { assertNever, Bug } from "../shared/bug";
import type { Clock } from "../shared/clock";
import type { Frame } from "../shared/link/frames";
import type { TerminalDetails } from "../shared/link/schemas";
import type { LinkHandlers, LinkSession } from "../shared/link/session";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../shared/outcome";
import type { OperationRecord } from "./operation-record";
import { runRecordedChange } from "./run-recorded-change";
import { SessionGuard, type SessionRefusal } from "./session-guard";
import type { StateEvents } from "./state-events";
import type { SupervisorPart } from "./supervisor";
import type { InputTarget } from "./terminal-input";
import { TerminalOutput } from "./terminal-output";

const SCROLLBACK_LINES = 2000;
const MAX_READ_LINES = 2000;
const DEFAULT_READ_LINES = 60;
const CLOSE_KILL_DELAY_MS = 1500; // addition to the specification
const TERMINAL_NAME = "xterm-256color";
const OPEN_IN_USE_TEXT = "a terminal with this identifier already exists";
const CHANNEL_IN_USE_TEXT = "this channel is already in use";

type OpenParams = {
  terminal: string;
  op: string;
  argv: string[];
  env: Record<string, string>;
  cwd: string;
  cols: number;
  rows: number;
};

type AttachParams = {
  terminal: string;
  generation: number;
  channel: number;
};

type DetachParams = {
  terminal: string;
  generation: number;
  channel: number;
};

type ResizeParams = {
  terminal: string;
  generation: number;
  cols: number;
  rows: number;
};

type CloseParams = {
  terminal: string;
  op: string;
};

type ReadParams = {
  terminal: string;
  lines?: number;
};

type StateParams = {
  terminal: string;
};

type PendingAttach = {
  readonly chunks: Uint8Array[];
  readonly resolve: (result: Outcome<unknown, string>) => void;
};

type TerminalLinkOutput = {
  write(channel: number, bytes: Uint8Array): boolean;
  onDrain(run: () => void): () => void;
};

type Subscription = {
  readonly session: LinkSession;
  readonly channel: number;
  readonly terminal: TerminalRecord;
  readonly output: TerminalOutput;
  stopDrain: (() => void) | undefined;
  pending: PendingAttach | undefined;
};

type TerminalRecord = {
  readonly terminal: string;
  readonly generation: number;
  readonly op: string;
  cols: number;
  rows: number;
  state: "running" | "ended";
  exitCode: number | null;
  readonly headless: HeadlessTerminal;
  readonly serialize: SerializeAddon;
  readonly process: Bun.Subprocess;
  readonly pty: Bun.Terminal;
  readonly exited: Promise<number>;
  readonly subscriptions: Set<Subscription>;
  killTimer: (() => void) | undefined;
  closing: Promise<void> | undefined;
};

function reportError(error: unknown): void {
  process.stderr.write(`manamurl supervisor: ${String(error)}\n`);
}

function absent(terminal: string): Outcome<never, "absent"> {
  return failure("absent", `no terminal ${terminal}`);
}

export class Terminals implements SupervisorPart {
  private readonly clock: Clock;
  private readonly onChange: (() => void) | undefined;
  private readonly terminals = new Map<string, TerminalRecord>();
  private readonly exits = new Map<string, number>();
  private readonly generations = new Map<string, number>();
  private readonly guards = new Map<LinkSession, SessionGuard>();
  private readonly subscriptionsBySession = new Map<LinkSession, Map<number, Subscription>>();
  private readonly linkOutputs = new Map<LinkSession, TerminalLinkOutput>();
  private events: StateEvents | undefined;
  private record: OperationRecord | undefined;

  constructor(deps: { clock: Clock; onChange?: () => void }) {
    this.clock = deps.clock;
    this.onChange = deps.onChange;
  }

  useRecord(record: OperationRecord): void {
    this.record = record;
  }

  onStart(events: StateEvents): void {
    this.events = events;
  }

  useLinkOutput(session: LinkSession, output: TerminalLinkOutput): void {
    this.linkOutputs.set(session, output);
  }

  handlers(session: LinkSession): LinkHandlers {
    return {
      "term.open": async (params) => this.openChanged(params as OpenParams),
      "term.attach": (params) => this.attach(session, params as AttachParams),
      "term.detach": async (params) => this.detach(session, params as DetachParams),
      "term.resize": async (params) => this.resize(session, params as ResizeParams),
      "term.close": async (params) => this.closeChanged(params as CloseParams),
      "term.read": async (params) => this.read(params as ReadParams),
      "term.state": async (params) => this.state(params as StateParams),
    };
  }

  onData(session: LinkSession, frame: Frame): void {
    if (frame.kind !== 2) {
      return;
    }
    const subscription = this.subscriptionsBySession.get(session)?.get(frame.channel);
    if (subscription === undefined || subscription.pending !== undefined) {
      return;
    }
    const record = subscription.terminal;
    if (record.state !== "running" || record.pty.closed) {
      return;
    }
    try {
      record.pty.write(frame.payload);
    } catch (error) {
      reportError(error);
    }
  }

  onLinkClosed(session: LinkSession): void {
    this.guards.delete(session);
    this.linkOutputs.delete(session);
    const channels = this.subscriptionsBySession.get(session);
    if (channels === undefined) {
      return;
    }
    for (const subscription of [...channels.values()]) {
      this.removeSubscription(subscription);
    }
  }

  list(): TerminalDetails[] {
    return [...this.terminals.values()].map((record) => this.details(record));
  }

  input(id: string): Found<InputTarget> {
    const record = this.terminals.get(id);
    if (record === undefined) {
      return ABSENT;
    }
    return found({
      write: (data: string): Outcome<true, "closed"> => {
        if (record.state !== "running" || record.pty.closed) {
          return failure("closed", `the terminal ${id} is closed`);
        }
        try {
          record.pty.write(data);
        } catch (error) {
          reportError(error);
          return failure("closed", `the terminal ${id} is closed`);
        }
        return success(true);
      },
      isRunning: (): boolean => record.state === "running" && !record.pty.closed,
    });
  }

  async stop(): Promise<void> {
    const records = [...this.terminals.values()];
    await Promise.all(records.map((record) => this.closeRecord(record)));
  }

  private details(record: TerminalRecord): TerminalDetails {
    return {
      terminal: record.terminal,
      generation: record.generation,
      cols: record.cols,
      rows: record.rows,
      state: record.state,
      exitCode: record.exitCode,
    };
  }

  private changed(): void {
    this.onChange?.();
  }

  private guardFor(session: LinkSession): SessionGuard {
    let guard = this.guards.get(session);
    if (guard === undefined) {
      guard = new SessionGuard((terminal) => {
        const record = this.terminals.get(terminal);
        return record === undefined ? ABSENT : found(record.generation);
      });
      this.guards.set(session, guard);
    }
    return guard;
  }

  private refused(
    result: Outcome<true, SessionRefusal>,
    terminal: string,
  ): Outcome<true, string> | undefined {
    switch (result.kind) {
      case "success":
        return undefined;
      case "failure":
        return failure(result.reason, `${result.reason}: ${terminal}`);
      case "unknown":
        throw new Bug(result.message);
      default:
        return assertNever(result);
    }
  }

  private requireRecord(): OperationRecord {
    if (this.record === undefined) {
      throw new Bug("the terminals have no operation record");
    }
    return this.record;
  }

  private async openChanged(params: OpenParams): Promise<Outcome<unknown, string>> {
    const record = this.requireRecord();
    return await runRecordedChange(
      record,
      { op: params.op, method: "term.open", params },
      async () => this.examineOpen(params.op),
      async () => await this.open(params),
    );
  }

  private async examineOpen(op: string): Promise<Outcome<Found<unknown>>> {
    for (const terminal of this.terminals.values()) {
      if (terminal.op === op) {
        return success(found(this.details(terminal)));
      }
    }
    return success(ABSENT);
  }

  private async closeChanged(params: CloseParams): Promise<Outcome<unknown, string>> {
    const record = this.requireRecord();
    return await runRecordedChange(
      record,
      { op: params.op, method: "term.close", params },
      async () => this.examineClose(params.terminal),
      async () => await this.close(params),
    );
  }

  private async examineClose(terminal: string): Promise<Outcome<Found<unknown>>> {
    const live = this.terminals.get(terminal);
    if (live !== undefined) {
      if (live.state === "ended" && live.exitCode !== null) {
        return success(found(live.exitCode));
      }
      return success(ABSENT);
    }
    const exitCode = this.exits.get(terminal);
    if (exitCode === undefined) {
      return success(ABSENT);
    }
    return success(found(exitCode));
  }

  private async open(params: OpenParams): Promise<Outcome<TerminalDetails, string>> {
    if (this.terminals.has(params.terminal)) {
      return failure("in_use", OPEN_IN_USE_TEXT);
    }
    this.exits.delete(params.terminal);

    const headless = new HeadlessTerminal({
      cols: params.cols,
      rows: params.rows,
      scrollback: SCROLLBACK_LINES,
      allowProposedApi: true,
    });
    const serialize = new SerializeAddon();
    headless.loadAddon(serialize);

    let record: TerminalRecord | undefined;
    let child: Bun.Subprocess;
    try {
      child = Bun.spawn(params.argv, {
        cwd: params.cwd,
        env: { ...process.env, ...params.env, TERM: TERMINAL_NAME },
        terminal: {
          cols: params.cols,
          rows: params.rows,
          data: (_terminal, data) => {
            if (record !== undefined) {
              this.output(record, data);
            }
          },
        },
      });
    } catch (error) {
      headless.dispose();
      const text = error instanceof Error ? error.message : String(error);
      return failure("not_started", `the program did not start: ${text}`, text);
    }

    const pty = child.terminal;
    if (pty === undefined) {
      headless.dispose();
      throw new Bug("Bun.spawn with the terminal option gave no terminal");
    }

    const exited = child.exited;
    const generation = (this.generations.get(params.terminal) ?? 0) + 1;
    this.generations.set(params.terminal, generation);
    const terminal: TerminalRecord = {
      terminal: params.terminal,
      generation,
      op: params.op,
      cols: params.cols,
      rows: params.rows,
      state: "running",
      exitCode: null,
      headless,
      serialize,
      process: child,
      pty,
      exited,
      subscriptions: new Set(),
      killTimer: undefined,
      closing: undefined,
    };
    record = terminal;
    this.terminals.set(params.terminal, terminal);

    void exited
      .then((exitCode) => {
        if (terminal.state === "ended") {
          return;
        }
        terminal.state = "ended";
        terminal.exitCode = exitCode;
        this.exits.set(terminal.terminal, exitCode);
        if (terminal.killTimer !== undefined) {
          terminal.killTimer();
          terminal.killTimer = undefined;
        }
        this.changed();
      })
      .catch((error: unknown) => {
        reportError(error);
      });

    this.changed();
    return success(this.details(terminal));
  }

  private attach(session: LinkSession, params: AttachParams): Promise<Outcome<unknown, string>> {
    const allowed = this.guardFor(session).attach(
      params.terminal,
      params.generation,
      params.channel,
    );
    const refused = this.refused(allowed, params.terminal);
    if (refused !== undefined) {
      return Promise.resolve(refused);
    }
    const record = this.terminals.get(params.terminal);
    if (record === undefined) {
      this.guardFor(session).detach(params.terminal, params.generation);
      return Promise.resolve(absent(params.terminal));
    }
    const existing = this.subscriptionsBySession.get(session);
    if (existing?.has(params.channel) === true) {
      this.guardFor(session).detach(params.terminal, params.generation);
      return Promise.resolve(failure("in_use", CHANNEL_IN_USE_TEXT));
    }
    const channels = existing ?? new Map<number, Subscription>();
    if (existing === undefined) {
      this.subscriptionsBySession.set(session, channels);
    }

    const linkOutput = this.linkOutputs.get(session);
    return new Promise<Outcome<unknown, string>>((resolve) => {
      const output = new TerminalOutput({
        write: (bytes) => {
          if (linkOutput !== undefined) {
            return linkOutput.write(params.channel, bytes);
          }
          const sent = session.sendData({
            kind: 1,
            channel: params.channel,
            payload: bytes,
          });
          if (sent.kind === "failure") {
            reportError(sent.message);
          }
          return true;
        },
        lagged: () => {
          this.lagged(session, params.channel);
        },
      });
      const subscription: Subscription = {
        session,
        channel: params.channel,
        terminal: record,
        output,
        stopDrain: undefined,
        pending: { chunks: [], resolve },
      };
      subscription.stopDrain = linkOutput?.onDrain(() => output.drained());
      channels.set(params.channel, subscription);
      record.subscriptions.add(subscription);

      record.headless.write("", () => {
        const pending = subscription.pending;
        if (pending === undefined) {
          return;
        }
        if (
          this.terminals.get(record.terminal) !== record ||
          channels.get(params.channel) !== subscription
        ) {
          subscription.pending = undefined;
          record.subscriptions.delete(subscription);
          pending.resolve(absent(params.terminal));
          return;
        }

        const screen = record.serialize.serialize();
        subscription.pending = undefined;
        pending.resolve(success({ cols: record.cols, rows: record.rows, screen }));

        if (pending.chunks.length > 0) {
          const chunks = pending.chunks;
          queueMicrotask(() => {
            for (const chunk of chunks) {
              if (
                this.terminals.get(record.terminal) !== record ||
                channels.get(params.channel) !== subscription
              ) {
                return;
              }
              subscription.output.push(chunk);
            }
          });
        }
      });
    });
  }

  private async detach(session: LinkSession, params: DetachParams): Promise<Outcome<true, string>> {
    const allowed = this.guardFor(session).detach(params.terminal, params.generation);
    const refused = this.refused(allowed, params.terminal);
    if (refused !== undefined) {
      return refused;
    }
    const record = this.terminals.get(params.terminal);
    if (record === undefined) {
      return absent(params.terminal);
    }
    const subscription = this.subscriptionsBySession.get(session)?.get(params.channel);
    if (subscription !== undefined && subscription.terminal === record) {
      this.removeSubscription(subscription);
    }
    return success(true);
  }

  private removeSubscription(subscription: Subscription): void {
    subscription.stopDrain?.();
    subscription.stopDrain = undefined;
    subscription.terminal.subscriptions.delete(subscription);
    const channels = this.subscriptionsBySession.get(subscription.session);
    if (channels !== undefined) {
      if (channels.get(subscription.channel) === subscription) {
        channels.delete(subscription.channel);
      }
      if (channels.size === 0) {
        this.subscriptionsBySession.delete(subscription.session);
      }
    }
    const pending = subscription.pending;
    if (pending !== undefined) {
      subscription.pending = undefined;
      pending.resolve(absent(subscription.terminal.terminal));
    }
  }

  private lagged(session: LinkSession, channel: number): void {
    const subscription = this.subscriptionsBySession.get(session)?.get(channel);
    if (subscription === undefined) {
      return;
    }
    this.events?.announce("terminal.lagged", {
      terminal: subscription.terminal.terminal,
      channel: subscription.channel,
    });
    this.removeSubscription(subscription);
    this.guardFor(session).detach(subscription.terminal.terminal, subscription.terminal.generation);
  }

  private output(record: TerminalRecord, data: Uint8Array): void {
    if (this.terminals.get(record.terminal) !== record) {
      return;
    }
    record.headless.write(data);
    for (const subscription of [...record.subscriptions]) {
      if (subscription.pending !== undefined) {
        subscription.pending.chunks.push(data.slice());
      } else {
        subscription.output.push(data.slice());
      }
    }
  }

  private async resize(session: LinkSession, params: ResizeParams): Promise<Outcome<true, string>> {
    const allowed = this.guardFor(session).check(params.terminal, params.generation);
    const refused = this.refused(allowed, params.terminal);
    if (refused !== undefined) {
      return refused;
    }
    const record = this.terminals.get(params.terminal);
    if (record === undefined) {
      return absent(params.terminal);
    }
    if (record.cols === params.cols && record.rows === params.rows) {
      return success(true);
    }
    record.pty.resize(params.cols, params.rows);
    record.headless.resize(params.cols, params.rows);
    record.cols = params.cols;
    record.rows = params.rows;
    this.changed();
    return success(true);
  }

  private async close(params: CloseParams): Promise<Outcome<number, string>> {
    const record = this.terminals.get(params.terminal);
    if (record === undefined) {
      return absent(params.terminal);
    }
    await this.closeRecord(record);
    const exitCode = record.exitCode;
    if (exitCode === null) {
      throw new Bug("the closed terminal has no exit code");
    }
    return success(exitCode);
  }

  private closeRecord(record: TerminalRecord): Promise<void> {
    if (record.closing !== undefined) {
      return record.closing;
    }
    const closing = this.finishClose(record);
    record.closing = closing;
    return closing;
  }

  private async finishClose(record: TerminalRecord): Promise<void> {
    for (const subscription of [...record.subscriptions]) {
      this.removeSubscription(subscription);
    }

    if (record.state === "running") {
      try {
        record.process.kill("SIGHUP");
      } catch (error) {
        reportError(error);
      }
      record.killTimer = this.clock.after(CLOSE_KILL_DELAY_MS, () => {
        record.killTimer = undefined;
        if (record.state === "running") {
          try {
            record.process.kill("SIGKILL");
          } catch (error) {
            reportError(error);
          }
        }
      });
      const exitCode = await record.exited;
      if (record.killTimer !== undefined) {
        record.killTimer();
        record.killTimer = undefined;
      }
      if (record.state === "running") {
        record.state = "ended";
        record.exitCode = exitCode;
        this.changed();
      }
      if (record.exitCode !== null) {
        this.exits.set(record.terminal, record.exitCode);
      }
    }

    if (this.terminals.get(record.terminal) === record) {
      this.terminals.delete(record.terminal);
      if (!record.pty.closed) {
        record.pty.close();
      }
      record.headless.dispose();
      this.changed();
    }
  }

  private async read(
    params: ReadParams,
  ): Promise<Outcome<{ lines: string[]; cut: boolean }, string>> {
    const record = this.terminals.get(params.terminal);
    if (record === undefined) {
      return absent(params.terminal);
    }
    await new Promise<void>((resolve) => {
      record.headless.write("", () => resolve());
    });
    const lines = this.textLines(record);
    const requested = params.lines ?? DEFAULT_READ_LINES;
    const count = Math.min(requested, MAX_READ_LINES);
    const cut = requested > MAX_READ_LINES;
    const selected = lines.slice(Math.max(0, lines.length - count));
    return success({ lines: selected, cut });
  }

  private textLines(record: TerminalRecord): string[] {
    const buffer = record.headless.buffer.active;
    const lines: string[] = [];
    for (let index = 0; index < buffer.length; index++) {
      const line = buffer.getLine(index);
      lines.push(line === undefined ? "" : line.translateToString(true));
    }
    while (lines.length > 0 && lines[lines.length - 1] === "") {
      lines.pop();
    }
    return lines;
  }

  private async state(
    params: StateParams,
  ): Promise<Outcome<{ state: "running" | "ended"; exitCode: number | null }, string>> {
    const record = this.terminals.get(params.terminal);
    if (record === undefined) {
      return absent(params.terminal);
    }
    return success({ state: record.state, exitCode: record.exitCode });
  }
}
