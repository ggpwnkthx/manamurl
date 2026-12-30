import { assertNever } from "../shared/bug";
import type { Clock } from "../shared/clock";
import type { HelloAnswer, StateEvent, TerminalDetails } from "../shared/link/schemas";
import { failure, type Outcome, success } from "../shared/outcome";
import type { SupervisorPart } from "./supervisor";

const POLL_INTERVAL_MS = 2000; // addition to the specification
const BAD_TABLE_TEXT = "the port table has no head line";
const NOT_KNOWN = "not_known";

function tableLines(text: string): string[] | undefined {
  const lines = text.split(/\r?\n/);
  const head = lines[0];
  if (head === undefined || !head.includes("local_address")) {
    return undefined;
  }
  return lines.slice(1);
}

function addListeners(lines: string[], ports: Set<number>): void {
  for (const line of lines) {
    const fields = line.trim().split(/\s+/);
    if (fields.length < 4) {
      continue;
    }
    if (fields[3] !== "0A") {
      continue;
    }
    const local = fields[1];
    if (local === undefined) {
      continue;
    }
    const colon = local.lastIndexOf(":");
    if (colon < 0) {
      continue;
    }
    const port = Number.parseInt(local.slice(colon + 1), 16);
    if (Number.isInteger(port) && port >= 0) {
      ports.add(port);
    }
  }
}

export function parseListeners(tcp: string, tcp6: string): Outcome<number[], "bad_table"> {
  const tcpLines = tableLines(tcp);
  const tcp6Lines = tableLines(tcp6);
  if (tcpLines === undefined || tcp6Lines === undefined) {
    return failure("bad_table", BAD_TABLE_TEXT);
  }
  const ports = new Set<number>();
  addListeners(tcpLines, ports);
  addListeners(tcp6Lines, ports);
  return success([...ports].sort((left, right) => left - right));
}

function sameTerminal(left: TerminalDetails, right: TerminalDetails): boolean {
  return (
    left.terminal === right.terminal &&
    left.generation === right.generation &&
    left.cols === right.cols &&
    left.rows === right.rows &&
    left.state === right.state &&
    left.exitCode === right.exitCode
  );
}

function copyTerminal(details: TerminalDetails): TerminalDetails {
  return {
    terminal: details.terminal,
    generation: details.generation,
    cols: details.cols,
    rows: details.rows,
    state: details.state,
    exitCode: details.exitCode,
  };
}

export class SupervisorStatus implements SupervisorPart {
  private readonly clock: Clock;
  private readonly terminals: () => TerminalDetails[];
  private readonly readPorts: () => Promise<Outcome<number[], string>>;
  private readonly notify: (event: string, data: StateEvent) => void;
  private readonly instance: () => string;
  private revision = 0;
  private lastPorts: number[] | undefined;
  private lastTerminals = new Map<string, TerminalDetails>();
  private cancelTimer: (() => void) | undefined;
  private started = false;
  private stopped = false;

  constructor(deps: {
    clock: Clock;
    terminals(): TerminalDetails[];
    readPorts(): Promise<Outcome<number[], string>>;
    notify(event: string, data: StateEvent): void;
    instance(): string;
  }) {
    this.clock = deps.clock;
    this.terminals = deps.terminals;
    this.readPorts = deps.readPorts;
    this.notify = deps.notify;
    this.instance = deps.instance;
  }

  hello(): Partial<HelloAnswer> {
    return {
      revision: this.revision,
      terminals: this.terminals(),
      ports: this.lastPorts === undefined ? NOT_KNOWN : [...this.lastPorts],
    };
  }

  terminalsChanged(): void {
    const current = this.terminals();
    const currentById = new Map<string, TerminalDetails>();
    const set: Record<string, unknown> = {};
    const removed: string[] = [];

    for (const details of current) {
      const snapshot = copyTerminal(details);
      currentById.set(snapshot.terminal, snapshot);
      const previous = this.lastTerminals.get(snapshot.terminal);
      if (previous === undefined || !sameTerminal(previous, snapshot)) {
        set[snapshot.terminal] = snapshot;
      }
    }
    for (const identifier of this.lastTerminals.keys()) {
      if (!currentById.has(identifier)) {
        removed.push(identifier);
      }
    }
    this.lastTerminals = currentById;

    if (Object.keys(set).length === 0 && removed.length === 0) {
      return;
    }
    this.emit("terminals", set, removed);
  }

  start(): void {
    if (this.started || this.stopped) {
      return;
    }
    this.started = true;
    this.schedule();
    void this.poll();
  }

  stop(): void {
    this.stopped = true;
    if (this.cancelTimer !== undefined) {
      this.cancelTimer();
      this.cancelTimer = undefined;
    }
  }

  private schedule(): void {
    this.cancelTimer = this.clock.after(POLL_INTERVAL_MS, () => {
      this.cancelTimer = undefined;
      if (this.stopped) {
        return;
      }
      this.schedule();
      void this.poll();
    });
  }

  private async poll(): Promise<void> {
    if (this.stopped) {
      return;
    }
    const result = await this.readPorts();
    switch (result.kind) {
      case "success":
        if (!this.stopped) {
          this.applyPorts(result.value);
        }
        return;
      case "failure":
      case "unknown":
        return;
      default:
        return assertNever(result);
    }
  }

  private applyPorts(ports: number[]): void {
    const previous = this.lastPorts ?? [];
    const previousSet = new Set(previous);
    const currentSet = new Set(ports);
    const set: Record<string, unknown> = {};
    const removed: string[] = [];

    for (const port of ports) {
      if (!previousSet.has(port)) {
        set[String(port)] = true;
      }
    }
    for (const port of previous) {
      if (!currentSet.has(port)) {
        removed.push(String(port));
      }
    }
    this.lastPorts = [...ports];

    if (Object.keys(set).length === 0 && removed.length === 0) {
      return;
    }
    this.emit("ports", set, removed);
  }

  private emit(event: string, set: Record<string, unknown>, removed: string[]): void {
    this.revision += 1;
    this.notify(event, {
      instance: this.instance(),
      revision: this.revision,
      changes: { set, removed },
    });
  }
}
