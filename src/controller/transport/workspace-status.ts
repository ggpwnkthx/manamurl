import { AGENT_STATES } from "../../shared/agent-status";
import { readStatusEvent } from "../../shared/link/event-text";
import type { HelloAnswer, TerminalDetails } from "../../shared/link/schemas";
import { terminalDetailsSchema } from "../../shared/link/schemas";
import type { StateChanges } from "../../shared/link/state-event";
import { ABSENT, type Found, found } from "../../shared/outcome";
import { type OutsideText, outsideText, stripControlCharacters } from "../../shared/outside-text";

const MAX_TERMINALS = 256; // addition to CMP-10
const MAX_PORTS = 1024; // addition to CMP-10
const MAX_AGENT_MESSAGE_CHARACTERS = 4096; // addition to CMP-10

type AgentState = (typeof AGENT_STATES)[number];

export type LinkStatusView = {
  instance: string;
  revision: number;
  agent: { state: AgentState; message?: OutsideText };
  terminals: TerminalDetails[];
  ports: Found<number[]>;
  cut: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAgentState(value: unknown): value is AgentState {
  return typeof value === "string" && (AGENT_STATES as readonly string[]).includes(value);
}

function parsePort(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return undefined;
  }
  if (value < 1 || value > 65535) {
    return undefined;
  }
  return value;
}

function parsePortKey(key: string): number | undefined {
  if (!/^[0-9]+$/.test(key)) {
    return undefined;
  }
  const value = Number(key);
  if (!Number.isInteger(value) || String(value) !== key) {
    return undefined;
  }
  return parsePort(value);
}

function parseTerminal(value: unknown): TerminalDetails | undefined {
  const parsed = terminalDetailsSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function parseAgentMessage(raw: string): OutsideText {
  const cleaned = stripControlCharacters(outsideText(raw, "agent")).slice(
    0,
    MAX_AGENT_MESSAGE_CHARACTERS,
  );
  return outsideText(cleaned, "agent");
}

export class WorkspaceStatus {
  private readonly onBadEvent: ((name: string) => void) | undefined;
  private hasBaseline = false;
  private instance = "";
  private revision = 0;
  private agentState: AgentState = "unknown";
  private agentMessage: OutsideText | undefined;
  private terminalMap = new Map<string, TerminalDetails>();
  private portSet = new Set<number>();
  private portsKnown = false;
  private cut = false;

  constructor(options?: { onBadEvent?: (name: string) => void }) {
    this.onBadEvent = options?.onBadEvent;
  }

  baseline(hello: HelloAnswer): void {
    this.hasBaseline = true;
    this.instance = hello.instance;
    this.revision = hello.revision;
    this.cut = false;
    this.agentState = "unknown";
    this.agentMessage = undefined;
    this.terminalMap = new Map();
    this.portSet = new Set();
    this.portsKnown = false;

    if (isRecord(hello.agent)) {
      this.agentState = isAgentState(hello.agent.state) ? hello.agent.state : "unknown";
      const message = hello.agent.message;
      if (typeof message === "string") {
        this.agentMessage = parseAgentMessage(message);
      }
    }

    const terminals = hello.terminals;
    if (Array.isArray(terminals)) {
      for (const entry of terminals) {
        const parsed = parseTerminal(entry);
        if (parsed !== undefined) {
          this.addTerminal(parsed);
        }
      }
    } else if (isRecord(terminals)) {
      for (const [key, entry] of Object.entries(terminals)) {
        const parsed = parseTerminal(entry);
        if (parsed !== undefined && parsed.terminal === key) {
          this.addTerminal(parsed);
        }
      }
    }

    const ports = hello.ports;
    if (ports === "not_known") {
      this.portsKnown = false;
    } else if (Array.isArray(ports)) {
      this.portsKnown = true;
      for (const entry of ports) {
        const port = parsePort(entry);
        if (port !== undefined) {
          this.addPort(port);
        }
      }
    } else if (isRecord(ports)) {
      this.portsKnown = true;
      for (const [key, value] of Object.entries(ports)) {
        const port = parsePortKey(key);
        if (port !== undefined && value === true) {
          this.addPort(port);
        }
      }
    } else {
      this.portsKnown = false;
    }
  }

  apply(event: string, changes: StateChanges): void {
    const read = readStatusEvent(event, changes);
    if (read.kind === "failure") {
      this.onBadEvent?.(event);
      return;
    }
    if (read.kind !== "success") {
      return;
    }
    if (!this.hasBaseline) {
      return;
    }
    switch (read.value.name) {
      case "agent":
        this.applyAgent(changes.set, changes.removed);
        break;
      case "terminals":
        this.applyTerminals(changes.set, changes.removed);
        break;
      case "ports":
        this.applyPorts(changes.set, changes.removed);
        break;
      default:
        return;
    }
  }

  terminals(): ReadonlyMap<string, TerminalDetails> {
    return this.terminalMap;
  }

  ports(): Found<readonly number[]> {
    if (!this.portsKnown) {
      return ABSENT;
    }
    return found(Array.from(this.portSet).sort((left, right) => left - right));
  }

  view(): LinkStatusView | undefined {
    if (!this.hasBaseline) {
      return undefined;
    }
    const agent: LinkStatusView["agent"] =
      this.agentMessage === undefined
        ? { state: this.agentState }
        : { state: this.agentState, message: this.agentMessage };
    const ports = this.ports();
    return {
      instance: this.instance,
      revision: this.revision,
      agent,
      terminals: Array.from(this.terminalMap.values(), (terminal) => ({ ...terminal })),
      ports: ports.found ? found([...ports.item]) : ABSENT,
      cut: this.cut,
    };
  }

  private addTerminal(terminal: TerminalDetails): void {
    if (this.terminalMap.has(terminal.terminal)) {
      this.terminalMap.set(terminal.terminal, terminal);
      return;
    }
    if (this.terminalMap.size >= MAX_TERMINALS) {
      this.cut = true;
      return;
    }
    this.terminalMap.set(terminal.terminal, terminal);
  }

  private addPort(port: number): void {
    if (this.portSet.has(port)) {
      return;
    }
    if (this.portSet.size >= MAX_PORTS) {
      this.cut = true;
      return;
    }
    this.portSet.add(port);
  }

  private applyAgent(set: Record<string, unknown>, removed: string[]): void {
    if (Object.hasOwn(set, "state")) {
      const state = set.state;
      this.agentState = isAgentState(state) ? state : "unknown";
    }
    if (Object.hasOwn(set, "message")) {
      const message = set.message;
      this.agentMessage = typeof message === "string" ? parseAgentMessage(message) : undefined;
    }
    for (const key of removed) {
      if (key === "state") {
        this.agentState = "unknown";
      } else if (key === "message") {
        this.agentMessage = undefined;
      }
    }
  }

  private applyTerminals(set: Record<string, unknown>, removed: string[]): void {
    for (const [key, value] of Object.entries(set)) {
      const terminal = parseTerminal(value);
      if (terminal !== undefined && terminal.terminal === key) {
        this.addTerminal(terminal);
      }
    }
    for (const key of removed) {
      this.terminalMap.delete(key);
    }
  }

  private applyPorts(set: Record<string, unknown>, removed: string[]): void {
    for (const [key, value] of Object.entries(set)) {
      const port = parsePortKey(key);
      if (port !== undefined && value === true) {
        this.addPort(port);
      }
    }
    for (const key of removed) {
      const port = parsePortKey(key);
      if (port !== undefined) {
        this.portSet.delete(port);
      }
    }
  }
}
