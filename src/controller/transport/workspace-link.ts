import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { LinkCatalogEntry } from "../../shared/link/catalog";
import type { Frame } from "../../shared/link/frames";
import {
  LINK_REFUSED_TEXT,
  PROTOCOL,
  type ProtocolSupport,
  selectProtocol,
} from "../../shared/link/protocol";
import { type HelloAnswer, helloAnswerSchema } from "../../shared/link/schemas";
import { type LinkHandlers, LinkSession, type RequestReason } from "../../shared/link/session";
import { failure, type Outcome, unknown } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { HostEngine } from "../containers/host-engine";
import type { ByteProcess } from "./host-command";

export type LinkStatus = {
  state: "opening" | "open" | "down" | "closed" | "refused";
  cause?: string;
  hello?: HelloAnswer;
};

export type FunctionLists = {
  supports: readonly string[];
  needs: readonly string[];
};

export const CONTROLLER_FUNCTIONS: FunctionLists = {
  supports: [],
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
};

type Waiter = {
  readonly method: string;
  readonly params: unknown;
  readonly limitMs: number | undefined;
  readonly resolve: (result: Outcome<unknown, RequestReason>) => void;
};

const HELLO_LIMIT_MS = 30_000; // TRN-31
const NOT_OPEN_TEXT = "the link is not open";

export class WorkspaceLink {
  private readonly deps: LinkDeps;
  private currentStatus: LinkStatus = { state: "closed" };
  private session: LinkSession | undefined;
  private process_: ByteProcess | undefined;
  private waiters: Waiter[] = [];

  constructor(deps: LinkDeps) {
    this.deps = deps;
  }

  start(): void {
    const state = this.currentStatus.state;
    if (state === "opening" || state === "open") {
      return;
    }
    this.updateStatus({ state: "opening" });
    const process = this.deps.open();
    let session: LinkSession | undefined;
    const created = new LinkSession({
      side: "controller",
      send(bytes) {
        process.write(bytes);
      },
      drop: (cause) => {
        if (session !== undefined) {
          this.goDown(session, process, cause, true);
        }
      },
      clock: this.deps.clock,
      handlers: this.deps.handlers ?? {},
      onEvent: (name, data) => {
        this.deps.onEvent?.(name, data);
      },
      onData: (frame) => {
        this.deps.onData?.(frame);
      },
      ...(this.deps.catalog === undefined ? {} : { catalog: this.deps.catalog }),
    });
    session = created;
    this.session = created;
    this.process_ = process;
    process.onBytes((bytes) => {
      created.receive(bytes);
    });
    process.onEnd((cause) => {
      this.handleEnd(cause, created, process);
    });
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
    };
    void created.request("hello", helloParams, HELLO_LIMIT_MS).then((result) => {
      this.handleHello(result, created, process, support);
    });
  }

  close(): void {
    if (this.currentStatus.state === "closed") {
      return;
    }
    const session = this.session;
    const process = this.process_;
    this.session = undefined;
    this.process_ = undefined;
    if (session !== undefined) {
      session.close();
    }
    this.rejectWaiters();
    this.updateStatus({ state: "closed" });
    if (process !== undefined) {
      process.kill();
    }
  }

  status(): LinkStatus {
    return this.currentStatus;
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
  ): void {
    if (this.session !== session) {
      return;
    }
    if (this.currentStatus.state !== "opening") {
      return;
    }
    switch (result.kind) {
      case "success": {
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
            this.refuse(session, process, selected.message);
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
          );
          return;
        }
        const neededByController = functions.needs.find(
          (name) => !parsed.data.supports.includes(name),
        );
        if (neededByController !== undefined) {
          this.refuse(session, process, LINK_REFUSED_TEXT);
          return;
        }
        session.setPeerFunctions(parsed.data.supports);
        this.updateStatus({ state: "open", hello: parsed.data });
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
        this.goDown(session, process, result.message, true);
        return;
      default:
        assertNever(result);
        return;
    }
  }

  private refuse(session: LinkSession, process: ByteProcess, cause: string): void {
    if (this.session !== session) {
      return;
    }
    if (this.currentStatus.state !== "opening") {
      return;
    }
    this.session = undefined;
    this.process_ = undefined;
    session.close();
    this.rejectWaiters();
    this.updateStatus({ state: "refused", cause });
    process.kill();
  }

  private handleEnd(cause: string, session: LinkSession, process: ByteProcess): void {
    if (this.session !== session) {
      return;
    }
    const state = this.currentStatus.state;
    if (state !== "opening" && state !== "open") {
      return;
    }
    this.goDown(session, process, cause, false);
  }

  private goDown(session: LinkSession, process: ByteProcess, cause: string, kill: boolean): void {
    if (this.session !== session) {
      return;
    }
    const state = this.currentStatus.state;
    if (state === "down" || state === "closed") {
      return;
    }
    this.session = undefined;
    this.process_ = undefined;
    session.close();
    this.rejectWaiters();
    this.updateStatus({ state: "down", cause });
    if (kill) {
      process.kill();
    }
  }

  private rejectWaiters(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const waiter of waiters) {
      waiter.resolve(unknown("connection_lost", NOT_OPEN_TEXT));
    }
  }

  private updateStatus(status: LinkStatus): void {
    this.currentStatus = status;
    this.deps.onStatus?.(status);
  }
}

export function workspaceLink(
  engine: HostEngine,
  container: string,
  deps: Omit<LinkDeps, "open">,
): WorkspaceLink {
  return new WorkspaceLink({
    ...deps,
    open: () =>
      engine.openStream(["exec", "-i", container, "/opt/manamurl/bin/manamurl", "connect"]),
  });
}
