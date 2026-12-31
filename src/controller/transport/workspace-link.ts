import { z } from "zod";
import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { ForwardTable } from "../../shared/forward-channel";
import {
  type HelloRefused,
  helloRefusedSchema,
  LINK_CATALOG,
  type LinkCatalogEntry,
} from "../../shared/link/catalog";
import { changeAnswerSchema } from "../../shared/link/change-answer";
import type { Frame } from "../../shared/link/frames";
import {
  LINK_REFUSED_TEXT,
  PROTOCOL,
  type ProtocolSupport,
  selectProtocol,
} from "../../shared/link/protocol";
import {
  type HelloAnswer,
  helloAnswerSchema,
  stateEventSchema as legacyStateEventSchema,
} from "../../shared/link/schemas";
import { type LinkHandlers, LinkSession, type RequestReason } from "../../shared/link/session";
import { type StateChanges, stateEventSchema } from "../../shared/link/state-event";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { HostEngine } from "../containers/host-engine";
import type { ByteProcess } from "./host-command";
import { StateEventReader } from "./state-events";
import {
  notAvailable,
  type SupervisorRequestHandler,
  supervisorHandlers,
} from "./supervisor-requests";
import { TerminalClients } from "./terminal-clients";
import { WorkspaceStatus } from "./workspace-status";

export type LinkStatus = {
  state: "opening" | "open" | "down" | "closed" | "refused";
  cause?: string;
  hello?: HelloAnswer;
  refused?: HelloRefused;
};

export type FunctionLists = {
  supports: readonly string[];
  needs: readonly string[];
};

export const CONTROLLER_FUNCTIONS: FunctionLists = {
  supports: ["tcp.confirm"],
  needs: [],
};

export type LinkDeps = {
  open: () => ByteProcess;
  clock: Clock;
  onStatus?: (status: LinkStatus) => void;
  onEvent?: (name: string, data: unknown) => void;
  onData?: (frame: Frame) => void;
  handlers?: LinkHandlers;
  catalog?: Record<string, LinkCatalogEntry>;
  protocol?: ProtocolSupport;
  functions?: FunctionLists;
  controllerId?: string;
};

type Waiter = {
  readonly method: string;
  readonly params: unknown;
  readonly limitMs: number | undefined;
  readonly resolve: (result: Outcome<unknown, RequestReason>) => void;
};

const HELLO_LIMIT_MS = 30_000; // TRN-31
const PING_INTERVAL_MS = 30_000; // TRN-32
const PING_LIMIT_MS = 20_000; // TRN-33
const FIRST_PAUSE_MS = 500; // TRN-35
const LAST_PAUSE_MS = 30_000; // TRN-35
const NOT_OPEN_TEXT = "the link is not open";
const CONNECTION_LOST_TEXT = "the link is closed before the answer";
const PING_FAILED_TEXT = "no answer to ping";
const BAD_CHANGE_ANSWER_TEXT =
  "The answer of the change does not have the fields of its operation.";
const SERVICE_TEXT_LIMIT = 64;
const MISSED_EVENT_CAUSE = "missed_event";
const RAW_STATE_EVENT_SCHEMA = z.unknown();

type StateListener = (name: string, changes: StateChanges) => void;
type StatusListener = (status: LinkStatus) => void;
type TerminalOutputListener = (bytes: Uint8Array) => void;

function isStateEventEntry(name: string, entry: LinkCatalogEntry): boolean {
  return entry.params === legacyStateEventSchema || name === "terminal.lagged";
}

function withRawStateEvents(
  base: Record<string, LinkCatalogEntry>,
): Record<string, LinkCatalogEntry> {
  const result: Record<string, LinkCatalogEntry> = {};
  for (const [name, entry] of Object.entries(base)) {
    result[name] = isStateEventEntry(name, entry)
      ? { ...entry, params: RAW_STATE_EVENT_SCHEMA }
      : entry;
  }
  return result;
}

export class WorkspaceLink {
  private readonly deps: LinkDeps;
  readonly terminals = new TerminalClients();
  readonly workspaceStatus = new WorkspaceStatus();
  readonly forwards: ForwardTable;
  private readonly baseCatalog: Record<string, LinkCatalogEntry>;
  private readonly sessionCatalog: Record<string, LinkCatalogEntry>;
  private readonly stateEvents = new StateEventReader();
  private readonly stateListeners = new Set<StateListener>();
  private readonly statusListeners = new Set<StatusListener>();
  private readonly terminalOutputListeners = new Map<number, Set<TerminalOutputListener>>();
  private terminalChannelCount = 0;
  private currentStatus: LinkStatus = { state: "closed" };
  private session: LinkSession | undefined;
  private process_: ByteProcess | undefined;
  private waiters: Waiter[] = [];
  private attempt = 0;
  private retryTimerCancel: (() => void) | undefined;
  private pingTimerCancel: (() => void) | undefined;
  private pauseMs = FIRST_PAUSE_MS;

  constructor(deps: LinkDeps) {
    this.deps = deps;
    this.baseCatalog = deps.catalog ?? LINK_CATALOG;
    this.sessionCatalog = withRawStateEvents(this.baseCatalog);
    this.forwards = new ForwardTable((frame) => {
      void this.sendData(frame);
    });
  }

  start(): void {
    const state = this.currentStatus.state;
    if (state === "opening" || state === "open" || state === "refused") {
      return;
    }
    this.cancelRetryTimer();
    this.cancelPingTimer();
    this.attempt += 1;
    const attempt = this.attempt;
    this.updateStatus({ state: "opening" });
    const process = this.deps.open();
    let session: LinkSession | undefined;
    const created = new LinkSession({
      side: "controller",
      send: (bytes) => {
        if (attempt !== this.attempt) {
          return;
        }
        process.write(bytes);
      },
      drop: (cause) => {
        if (attempt !== this.attempt) {
          return;
        }
        if (session !== undefined) {
          this.goDown(session, process, cause, true, attempt);
        }
      },
      clock: this.deps.clock,
      handlers: this.deps.handlers ?? {},
      onEvent: (name, data) => {
        if (attempt !== this.attempt || this.session === undefined) {
          return;
        }
        this.handleEvent(name, data, this.session, process, attempt);
      },
      onData: (frame) => {
        if (frame.kind === 1) {
          this.terminals.onData(frame);
          const listeners = this.terminalOutputListeners.get(frame.channel);
          if (listeners !== undefined) {
            for (const listener of [...listeners]) {
              listener(frame.payload);
            }
          }
          return;
        }
        if (frame.kind === 3 || frame.kind === 4 || frame.kind === 5) {
          this.forwards.receive(frame);
        }
        this.deps.onData?.(frame);
      },
      catalog: this.sessionCatalog,
    });
    session = created;
    this.session = created;
    this.process_ = process;
    process.onBytes((bytes) => {
      if (attempt !== this.attempt || this.session !== created) {
        return;
      }
      created.receive(bytes);
    });
    process.onEnd((cause) => {
      if (attempt !== this.attempt || this.session !== created) {
        return;
      }
      this.handleEnd(cause, created, process, attempt);
    });
    if (
      attempt !== this.attempt ||
      this.session !== created ||
      this.currentStatus.state !== "opening"
    ) {
      return;
    }
    const support = this.deps.protocol ?? PROTOCOL;
    const protocols = [
      support.newest.version,
      ...(support.previous === undefined ? [] : [support.previous.version]),
    ];
    const functions = this.deps.functions ?? CONTROLLER_FUNCTIONS;
    const helloParams = {
      protocols,
      supports: [...functions.supports],
      needs: [...functions.needs],
      ...(this.deps.controllerId === undefined ? {} : { controllerId: this.deps.controllerId }),
    };
    void created.request("hello", helloParams, HELLO_LIMIT_MS).then((result) => {
      this.handleHello(result, created, process, support, attempt);
    });
  }

  close(): void {
    if (this.currentStatus.state === "closed") {
      return;
    }
    this.attempt += 1;
    this.cancelRetryTimer();
    this.cancelPingTimer();
    const session = this.session;
    const process = this.process_;
    this.session = undefined;
    this.process_ = undefined;
    if (session !== undefined) {
      session.close();
    }
    this.forwards.closeAll();
    this.rejectWaiters();
    this.updateStatus({ state: "closed" });
    if (process !== undefined) {
      process.kill();
    }
  }

  status(): LinkStatus {
    return this.currentStatus;
  }

  onStateEvent(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  onTerminalOutput(channel: number, listener: TerminalOutputListener): () => void {
    let listeners = this.terminalOutputListeners.get(channel);
    if (listeners === undefined) {
      listeners = new Set<TerminalOutputListener>();
      this.terminalOutputListeners.set(channel, listeners);
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) {
        this.terminalOutputListeners.delete(channel);
      }
    };
  }

  nextTerminalChannel(): number {
    this.terminalChannelCount += 1;
    return this.terminalChannelCount;
  }

  onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  request(
    method: string,
    params: unknown,
    limitMs?: number,
  ): Promise<Outcome<unknown, RequestReason>> {
    const state = this.currentStatus.state;
    if (state === "opening") {
      return new Promise<Outcome<unknown, RequestReason>>((resolve) => {
        this.waiters.push({ method, params, limitMs, resolve });
      });
    }
    if (state !== "open" || this.session === undefined) {
      return Promise.resolve(unknown("connection_lost", NOT_OPEN_TEXT));
    }
    return this.session.request(method, params, limitMs);
  }

  sendData(frame: Frame): Outcome<true, "too_large" | "not_open"> {
    if (this.currentStatus.state !== "open" || this.session === undefined) {
      return failure("not_open", NOT_OPEN_TEXT);
    }
    return this.session.sendData(frame);
  }

  private handleHello(
    result: Outcome<unknown, RequestReason>,
    session: LinkSession,
    process: ByteProcess,
    support: ProtocolSupport,
    attempt: number,
  ): void {
    if (attempt !== this.attempt || this.session !== session) {
      return;
    }
    if (this.currentStatus.state !== "opening") {
      return;
    }
    switch (result.kind) {
      case "success": {
        const refused = helloRefusedSchema.safeParse(result.value);
        if (refused.success) {
          this.refuse(session, process, "not_owner", attempt, refused.data);
          return;
        }
        const parsed = helloAnswerSchema.safeParse(result.value);
        if (!parsed.success) {
          throw new Bug("the hello answer does not have the fields of its operation");
        }
        const selected = selectProtocol(support, parsed.data.protocol);
        switch (selected.kind) {
          case "success":
            session.setRules(selected.value);
            break;
          case "failure":
            this.refuse(session, process, selected.message, attempt);
            return;
          case "unknown":
            throw new Bug("selectProtocol gave an unknown result");
          default:
            assertNever(selected);
            return;
        }
        const functions = this.deps.functions ?? CONTROLLER_FUNCTIONS;
        const neededBySupervisor = parsed.data.needs.find(
          (name) => !functions.supports.includes(name),
        );
        if (neededBySupervisor !== undefined) {
          const shown = stripControlCharacters(outsideText(neededBySupervisor, "service")).slice(
            0,
            64,
          );
          this.refuse(
            session,
            process,
            `The supervisor needs the function ${shown}. Install the newest version of Manamurl.`,
            attempt,
          );
          return;
        }
        const neededByController = functions.needs.find(
          (name) => !parsed.data.supports.includes(name),
        );
        if (neededByController !== undefined) {
          this.refuse(session, process, LINK_REFUSED_TEXT, attempt);
          return;
        }
        session.setPeerFunctions(parsed.data.supports);
        this.forwards.setConfirms(parsed.data.supports.includes("tcp.confirm"));
        this.stateEvents.baseline(parsed.data.instance, parsed.data.revision);
        this.workspaceStatus.baseline(parsed.data);
        this.pauseMs = FIRST_PAUSE_MS;
        this.updateStatus({ state: "open", hello: parsed.data });
        this.schedulePing(attempt);
        const waiters = this.waiters;
        this.waiters = [];
        for (const waiter of waiters) {
          const answer = session.request(waiter.method, waiter.params, waiter.limitMs);
          void answer.then((value) => waiter.resolve(value));
        }
        return;
      }
      case "failure":
      case "unknown":
        this.goDown(session, process, result.message, true, attempt);
        return;
      default:
        assertNever(result);
        return;
    }
  }

  private refuse(
    session: LinkSession,
    process: ByteProcess,
    cause: string,
    attempt: number,
    refused?: HelloRefused,
  ): void {
    if (attempt !== this.attempt || this.session !== session) {
      return;
    }
    if (this.currentStatus.state !== "opening") {
      return;
    }
    this.attempt += 1;
    this.cancelRetryTimer();
    this.cancelPingTimer();
    this.session = undefined;
    this.process_ = undefined;
    session.close();
    this.forwards.closeAll();
    this.rejectWaiters();
    this.updateStatus({
      state: "refused",
      cause,
      ...(refused === undefined ? {} : { refused }),
    });
    process.kill();
  }

  private handleEnd(
    cause: string,
    session: LinkSession,
    process: ByteProcess,
    attempt: number,
  ): void {
    if (attempt !== this.attempt || this.session !== session) {
      return;
    }
    const state = this.currentStatus.state;
    if (state !== "opening" && state !== "open") {
      return;
    }
    this.goDown(session, process, cause, false, attempt);
  }

  private goDown(
    session: LinkSession,
    process: ByteProcess,
    cause: string,
    kill: boolean,
    attempt: number,
  ): void {
    if (attempt !== this.attempt || this.session !== session) {
      return;
    }
    const state = this.currentStatus.state;
    if (state === "down" || state === "closed" || state === "refused") {
      return;
    }
    this.cancelPingTimer();
    this.cancelRetryTimer();
    this.session = undefined;
    this.process_ = undefined;
    session.close();
    this.forwards.closeAll();
    this.rejectWaiters();
    this.terminals.sessionEnded();
    this.updateStatus({ state: "down", cause });
    if (kill) {
      process.kill();
    }
    this.scheduleRetry(attempt);
  }

  private scheduleRetry(attempt: number): void {
    const delay = this.pauseMs;
    this.pauseMs = Math.min(this.pauseMs * 2, LAST_PAUSE_MS);
    this.retryTimerCancel = this.deps.clock.after(delay, () => {
      this.retryTimerCancel = undefined;
      if (attempt !== this.attempt) {
        return;
      }
      if (this.currentStatus.state !== "down") {
        return;
      }
      this.start();
    });
  }

  private cancelRetryTimer(): void {
    const cancel = this.retryTimerCancel;
    this.retryTimerCancel = undefined;
    cancel?.();
  }

  private schedulePing(attempt: number): void {
    this.cancelPingTimer();
    this.pingTimerCancel = this.deps.clock.after(PING_INTERVAL_MS, () => {
      this.pingTimerCancel = undefined;
      this.sendPing(attempt);
    });
  }

  private sendPing(attempt: number): void {
    if (attempt !== this.attempt) {
      return;
    }
    const session = this.session;
    const process = this.process_;
    if (session === undefined || process === undefined) {
      return;
    }
    if (this.currentStatus.state !== "open") {
      return;
    }
    this.schedulePing(attempt);
    void session.request("ping", {}, PING_LIMIT_MS).then((result) => {
      this.handlePingResult(result, session, process, attempt);
    });
  }

  private handlePingResult(
    result: Outcome<unknown, RequestReason>,
    session: LinkSession,
    process: ByteProcess,
    attempt: number,
  ): void {
    if (attempt !== this.attempt || this.session !== session) {
      return;
    }
    if (this.currentStatus.state !== "open") {
      return;
    }
    if (result.kind === "success" && result.value === "pong") {
      return;
    }
    this.cancelPingTimer();
    this.goDown(session, process, PING_FAILED_TEXT, true, attempt);
  }

  private cancelPingTimer(): void {
    const cancel = this.pingTimerCancel;
    this.pingTimerCancel = undefined;
    cancel?.();
  }

  private rejectWaiters(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const waiter of waiters) {
      waiter.resolve(unknown("connection_lost", CONNECTION_LOST_TEXT));
    }
  }

  private handleEvent(
    name: string,
    data: unknown,
    session: LinkSession,
    process: ByteProcess,
    attempt: number,
  ): void {
    const entry = this.baseCatalog[name];
    if (entry === undefined || !isStateEventEntry(name, entry)) {
      this.deps.onEvent?.(name, data);
      return;
    }
    const parsed = stateEventSchema.safeParse(data);
    if (!parsed.success) {
      this.goDown(session, process, MISSED_EVENT_CAUSE, true, attempt);
      return;
    }
    const verdict = this.stateEvents.read(parsed.data);
    switch (verdict) {
      case "ignore":
        return;
      case "gap":
        this.goDown(session, process, MISSED_EVENT_CAUSE, true, attempt);
        return;
      case "apply": {
        this.workspaceStatus.apply(name, parsed.data.changes);
        for (const listener of [...this.stateListeners]) {
          listener(name, parsed.data.changes);
        }
        this.deps.onEvent?.(name, parsed.data);
        return;
      }
      default:
        assertNever(verdict);
    }
  }

  private updateStatus(status: LinkStatus): void {
    const previous = this.currentStatus.state;
    this.currentStatus = status;
    if (previous !== status.state && (status.state === "closed" || status.state === "refused")) {
      this.terminals.linkClosed();
    }
    this.deps.onStatus?.(status);
    for (const listener of [...this.statusListeners]) {
      listener(status);
    }
  }
}

function cleanServiceText(text: string): string {
  return stripControlCharacters(outsideText(text, "service")).slice(0, SERVICE_TEXT_LIMIT);
}

function withOperation(params: unknown, op: string): unknown {
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    throw new Bug("the parameters of a change are not an object");
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    result[key] = value;
  }
  result.op = op;
  return result;
}

export async function requestChange(
  link: WorkspaceLink,
  method: string,
  params: unknown,
  op: string,
): Promise<Outcome<unknown>> {
  const result = await link.request(method, withOperation(params, op));
  switch (result.kind) {
    case "success": {
      const parsed = changeAnswerSchema.safeParse(result.value);
      if (!parsed.success) {
        return unknown("bad_answer", BAD_CHANGE_ANSWER_TEXT);
      }
      switch (parsed.data.state) {
        case "done":
          return success(parsed.data.result);
        case "not_known":
          return unknown("no_answer", cleanServiceText(parsed.data.message));
        default:
          return assertNever(parsed.data);
      }
    }
    case "failure":
      return failure(result.reason, cleanServiceText(result.message));
    case "unknown":
      if (result.cause === "bad_answer") {
        return unknown("bad_answer", BAD_CHANGE_ANSWER_TEXT);
      }
      return result;
    default:
      return assertNever(result);
  }
}

export async function requestRead(
  link: WorkspaceLink,
  method: string,
  params: unknown,
  tries: number,
): Promise<Outcome<unknown>> {
  const entry = LINK_CATALOG[method];
  if (entry === undefined || entry.repeat !== "read") {
    throw new Bug(`the method ${method} is not a read`);
  }
  let last: Outcome<unknown> | undefined;
  for (let attempt = 0; attempt < tries; attempt += 1) {
    const result = await link.request(method, params);
    switch (result.kind) {
      case "success":
        return success(result.value);
      case "failure":
        return failure(result.reason, cleanServiceText(result.message));
      case "unknown":
        last = result;
        break;
      default:
        return assertNever(result);
    }
  }
  if (last === undefined) {
    throw new Bug("a read needs at least one try");
  }
  return last;
}

export function workspaceLink(
  engine: HostEngine,
  container: string,
  workspaceId: string,
  deps: Omit<LinkDeps, "open" | "handlers"> & { handle?: SupervisorRequestHandler },
): WorkspaceLink {
  const { handle = notAvailable, ...linkDeps } = deps;
  const handlers: LinkHandlers = {};
  const link = new WorkspaceLink({
    ...linkDeps,
    handlers,
    open: () =>
      engine.openStream(["exec", "-i", container, "/opt/manamurl/bin/manamurl", "connect"]),
  });
  Object.assign(handlers, supervisorHandlers(workspaceId, handle, link.forwards));
  return link;
}
