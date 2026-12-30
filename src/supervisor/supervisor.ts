import { chmod, lstat, mkdir, unlink } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";
import { assertNever, Bug } from "../shared/bug";
import type { Clock } from "../shared/clock";
import { ForwardTable } from "../shared/forward-channel";
import type { IdSource } from "../shared/id-source";
import type { LinkCatalogEntry, RepositoryInit } from "../shared/link/catalog";
import type { Frame } from "../shared/link/frames";
import { PROTOCOL } from "../shared/link/protocol";
import type { HelloAnswer } from "../shared/link/schemas";
import { type LinkHandlers, LinkSession, type RequestReason } from "../shared/link/session";
import { ABSENT, failure, found, type Outcome, success, unknown } from "../shared/outcome";
import { fileHandlers } from "./files";
import { tcpOpenHandler } from "./forward";
import { startGuestSocket } from "./guest-socket";
import { type OperationRecord, openOperationRecord } from "./operation-record";
import { examineRepositoryInit, initRepository } from "./repository-init";
import { runRecordedChange } from "./run-recorded-change";
import { SessionGuard } from "./session-guard";
import { StateEvents } from "./state-events";
import { supervisorLog } from "./supervisor-log";
import { typeInput } from "./terminal-input";
import { Terminals } from "./terminals";

const LISTEN_FAILURE_TEXT = "the supervisor cannot listen on its socket";
const CONNECTION_LOST_TEXT = "the controller is not connected";
const UNKNOWN_FIELD_TEXT = "not_known";

export type SupervisorPart = {
  handlers?(session: LinkSession): LinkHandlers;
  hello?(): Partial<HelloAnswer>;
  onData?(session: LinkSession, frame: Frame): void;
  onLinkClosed?(session: LinkSession): void;
  onStart?(events: StateEvents): void;
};

export type SupervisorDeps = {
  runDirectory: string;
  clock: Clock;
  ids: IdSource;
  parts: SupervisorPart[];
  catalog?: Record<string, LinkCatalogEntry>;
  functions?: {
    supports: readonly string[];
    needs: readonly string[];
  };
  recordPath?: string;
  workspaceRoot?: string;
};

export const SUPERVISOR_FUNCTIONS: {
  supports: readonly string[];
  needs: readonly string[];
} = {
  supports: ["tcp.confirm", "file.version"],
  needs: [],
};

export type Supervisor = {
  instance: string;
  session(): LinkSession | undefined;
  stop(): Promise<void>;
};

type Connection = {
  readonly socket: Socket;
  readonly session: LinkSession;
  readonly forwardTable: ForwardTable;
  hasHello: boolean;
  closed: boolean;
};

type TypeParams = {
  terminal: string;
  generation: number;
  text: string;
  submit: boolean;
};

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function reportError(error: unknown): void {
  process.stderr.write(`manamurl supervisor: ${String(error)}\n`);
}

function toHex(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) {
    text += byte.toString(16).padStart(2, "0");
  }
  return text;
}

function baseHello(instance: string): HelloAnswer {
  return {
    protocol: PROTOCOL.newest.version,
    instance,
    revision: 0,
    supports: [],
    needs: [],
    name: UNKNOWN_FIELD_TEXT,
    kernel: UNKNOWN_FIELD_TEXT,
    limits: UNKNOWN_FIELD_TEXT,
    agent: UNKNOWN_FIELD_TEXT,
    terminals: UNKNOWN_FIELD_TEXT,
    ports: UNKNOWN_FIELD_TEXT,
    engine: UNKNOWN_FIELD_TEXT,
    tests: UNKNOWN_FIELD_TEXT,
    repository: UNKNOWN_FIELD_TEXT,
    prompted: UNKNOWN_FIELD_TEXT,
  };
}

type RecordUser = { useRecord(record: OperationRecord): void };

function isRecordUser(part: SupervisorPart): part is SupervisorPart & RecordUser {
  return "useRecord" in part && typeof (part as RecordUser).useRecord === "function";
}

export async function startSupervisor(
  deps: SupervisorDeps,
): Promise<Outcome<Supervisor, "cannot_listen" | "not_readable">> {
  const { log, handlers: supervisorLogHandlers } = supervisorLog(deps.clock);
  log({
    level: "info",
    event: "supervisor.start",
    message: "The supervisor started.",
  });
  const socketPath = join(deps.runDirectory, "control.sock");
  const workspaceRoot = deps.workspaceRoot ?? "/workspace";
  const repositorySource = "/manamurl/repo";

  try {
    await mkdir(deps.runDirectory, { recursive: true, mode: 0o700 });
    await chmod(deps.runDirectory, 0o700);
  } catch {
    return failure("cannot_listen", LISTEN_FAILURE_TEXT);
  }

  const recordPath = deps.recordPath ?? join(deps.runDirectory, "operations.db");
  const openedRecord = openOperationRecord(recordPath, deps.clock);
  if (openedRecord.kind !== "success") {
    return openedRecord;
  }
  const record = openedRecord.value;
  for (const part of deps.parts) {
    if (isRecordUser(part)) {
      part.useRecord(record);
    }
  }

  try {
    await unlink(socketPath);
  } catch (error) {
    if (errorCode(error) !== "ENOENT") {
      record.close();
      return failure("cannot_listen", LISTEN_FAILURE_TEXT);
    }
  }

  const instance = toHex(deps.ids.randomBytes(16));
  const connections = new Set<Connection>();
  const terminalsPart = deps.parts.find((part): part is Terminals => part instanceof Terminals);
  let stopped = false;
  const stateEvents = new StateEvents(instance, (name, data) => {
    for (const connection of [...connections]) {
      if (!connection.closed) {
        connection.session.notify(name, data);
      }
    }
  });
  for (const part of deps.parts) {
    part.onStart?.(stateEvents);
  }

  const closeConnection = (connection: Connection, destroy: boolean): void => {
    if (connection.closed) {
      return;
    }
    connection.closed = true;
    connections.delete(connection);
    try {
      connection.session.close();
    } catch (error) {
      reportError(error);
    }
    for (const part of deps.parts) {
      try {
        part.onLinkClosed?.(connection.session);
      } catch (error) {
        reportError(error);
      }
    }
    connection.forwardTable.closeAll();
    if (destroy) {
      connection.socket.destroy();
    } else if (!connection.socket.destroyed) {
      connection.socket.end();
    }
  };

  const repositoryField = async (): Promise<"complete" | "not_complete"> => {
    const gitPath = join(workspaceRoot, ".git");
    let gitEntry: Awaited<ReturnType<typeof lstat>>;
    try {
      gitEntry = await lstat(gitPath);
    } catch {
      return "not_complete";
    }
    if (!gitEntry.isDirectory()) {
      return "not_complete";
    }
    try {
      await lstat(join(gitPath, "manamurl-checkout-open"));
      return "not_complete";
    } catch (error) {
      const code = errorCode(error);
      if (code === "ENOENT" || code === "ENOTDIR") {
        return "complete";
      }
      return "not_complete";
    }
  };

  const buildHello = async (): Promise<HelloAnswer> => {
    const answer = baseHello(instance);
    for (const part of deps.parts) {
      const extra = part.hello?.();
      if (extra !== undefined) {
        Object.assign(answer, extra);
      }
    }
    const functions = deps.functions ?? SUPERVISOR_FUNCTIONS;
    answer.protocol = PROTOCOL.newest.version;
    answer.instance = instance;
    answer.revision = stateEvents.revision();
    answer.supports = [...functions.supports];
    answer.needs = [...functions.needs];
    answer.repository = await repositoryField();
    return answer;
  };

  const accept = (socket: Socket): void => {
    log({
      level: "info",
      event: "supervisor.link",
      message: "The supervisor has a new link.",
      cause: instance,
    });
    const handlers: LinkHandlers = {
      ...fileHandlers(["/workspace", "/home/agent"], record),
      ...supervisorLogHandlers,
    };
    const forwardTable = new ForwardTable((frame) => {
      const sent = session.sendData(frame);
      if (sent.kind === "failure") {
        reportError(sent.message);
      }
    });
    let waitingForDrain = false;
    const drainListeners = new Set<() => void>();
    let session: LinkSession;
    session = new LinkSession({
      side: "supervisor",
      send(bytes) {
        if (connection.closed || socket.destroyed) {
          return;
        }
        try {
          const written = socket.write(bytes);
          waitingForDrain = !written;
        } catch (error) {
          reportError(error);
          closeConnection(connection, false);
        }
      },
      drop() {
        closeConnection(connection, false);
      },
      clock: deps.clock,
      handlers,
      onEvent() {},
      onData(frame) {
        if (frame.kind === 3 || frame.kind === 4 || frame.kind === 5) {
          forwardTable.receive(frame);
        }
        for (const part of deps.parts) {
          part.onData?.(session, frame);
        }
      },
      ...(deps.catalog === undefined ? {} : { catalog: deps.catalog }),
    });

    const connection: Connection = {
      socket,
      session,
      forwardTable,
      hasHello: false,
      closed: false,
    };
    terminalsPart?.useLinkOutput(session, {
      write(channel, bytes) {
        const sent = session.sendData({ kind: 1, channel, payload: bytes });
        if (sent.kind === "failure") {
          reportError(sent.message);
          return true;
        }
        return !waitingForDrain;
      },
      onDrain(run) {
        drainListeners.add(run);
        return () => {
          drainListeners.delete(run);
        };
      },
    });

    handlers.hello = async (params) => {
      const hello = params as { supports?: unknown };
      const supports = Array.isArray(hello.supports)
        ? hello.supports.filter((name): name is string => typeof name === "string")
        : [];
      session.setPeerFunctions(supports);
      forwardTable.setConfirms(supports.includes("tcp.confirm"));
      connection.hasHello = true;
      return success(await buildHello());
    };
    handlers.ping = async () => success("pong");
    for (const part of deps.parts) {
      const partHandlers = part.handlers?.(session) ?? {};
      for (const [name, handler] of Object.entries(partHandlers)) {
        if (name !== "hello" && name !== "ping") {
          handlers[name] = handler;
        }
      }
    }
    const guard = new SessionGuard((terminal) => {
      if (terminalsPart === undefined) {
        return ABSENT;
      }
      const details = terminalsPart.list().find((entry) => entry.terminal === terminal);
      return details === undefined ? ABSENT : found(details.generation);
    });
    handlers["term.type"] = async (rawParams) => {
      const params = rawParams as TypeParams;
      const checked = guard.check(params.terminal, params.generation);
      if (checked.kind !== "success") {
        switch (checked.kind) {
          case "failure":
            return failure(checked.reason, `${checked.reason}: ${params.terminal}`);
          case "unknown":
            throw new Bug(checked.message);
          default:
            return assertNever(checked);
        }
      }
      if (terminalsPart === undefined) {
        return failure("absent", `absent: ${params.terminal}`);
      }
      const target = terminalsPart.input(params.terminal);
      if (!target.found) {
        return failure("absent", `absent: ${params.terminal}`);
      }
      const result = await typeInput(target.item, params.text, params.submit);
      return success(result);
    };
    handlers["tcp.open"] = tcpOpenHandler(forwardTable);
    handlers["repo.init"] = async (rawParams) => {
      const params = rawParams as RepositoryInit & { op: string };
      const places = { root: workspaceRoot, source: repositorySource };
      const input: RepositoryInit = {
        branch: params.branch,
        base: params.base,
        mainBranch: params.mainBranch,
        ...(params.authorName === undefined ? {} : { authorName: params.authorName }),
        ...(params.authorEmail === undefined ? {} : { authorEmail: params.authorEmail }),
      };
      return await runRecordedChange(
        record,
        { op: params.op, method: "repo.init", params },
        async () => await examineRepositoryInit(places),
        async () => await initRepository(places, input),
      );
    };

    for (const [method, handler] of Object.entries(handlers)) {
      handlers[method] = async (params) => {
        const result = await handler(params);
        if (result.kind === "failure") {
          log({
            level: "warn",
            event: "supervisor.request_failed",
            message: `The request ${method} failed.`,
            code: "request-failed",
            cause: result.reason,
          });
        }
        return result;
      };
    }

    connections.add(connection);
    socket.on("data", (chunk: Buffer) => {
      if (connection.closed) {
        return;
      }
      try {
        session.receive(new Uint8Array(chunk));
      } catch (error) {
        reportError(error);
        closeConnection(connection, false);
      }
    });
    socket.on("drain", () => {
      waitingForDrain = false;
      for (const listener of [...drainListeners]) {
        listener();
      }
    });
    socket.on("end", () => {
      closeConnection(connection, false);
    });
    socket.on("close", () => {
      closeConnection(connection, false);
    });
    socket.on("error", (error) => {
      reportError(error);
      closeConnection(connection, false);
    });
  };

  const server: Server = createServer((socket) => {
    accept(socket);
  });

  const listened = await new Promise<boolean>((resolve) => {
    const onError = () => {
      resolve(false);
    };
    server.once("error", onError);
    server.listen(socketPath, () => {
      server.off("error", onError);
      resolve(true);
    });
  });

  if (!listened) {
    if (server.listening) {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
    record.close();
    return failure("cannot_listen", LISTEN_FAILURE_TEXT);
  }

  try {
    await chmod(socketPath, 0o600);
  } catch {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    try {
      await unlink(socketPath);
    } catch (unlinkError) {
      if (errorCode(unlinkError) !== "ENOENT") {
        reportError(unlinkError);
      }
    }
    record.close();
    return failure("cannot_listen", LISTEN_FAILURE_TEXT);
  }

  server.on("error", reportError);

  const guestStarted = await startGuestSocket(join(deps.runDirectory, "guest.sock"));
  if (guestStarted.kind !== "success") {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    try {
      await unlink(socketPath);
    } catch (error) {
      if (errorCode(error) !== "ENOENT") {
        reportError(error);
      }
    }
    record.close();
    return failure("cannot_listen", LISTEN_FAILURE_TEXT);
  }
  const guest = guestStarted.value;

  const currentSession = (): LinkSession | undefined => {
    if (stopped) {
      return undefined;
    }
    for (const connection of [...connections].reverse()) {
      if (!connection.closed && connection.hasHello) {
        return connection.session;
      }
    }
    return undefined;
  };

  const stop = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    stopped = true;
    const closed = new Promise<void>((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
    });
    for (const connection of [...connections]) {
      closeConnection(connection, true);
    }
    await closed;
    await guest.stop();
    record.close();
    try {
      await unlink(socketPath);
    } catch (error) {
      if (errorCode(error) !== "ENOENT") {
        reportError(error);
      }
    }
  };

  return success({
    instance,
    session: currentSession,
    stop,
  });
}

export async function requestController(
  supervisor: Supervisor,
  method: string,
  params: unknown,
): Promise<Outcome<unknown, RequestReason>> {
  const session = supervisor.session();
  if (session === undefined) {
    return unknown("connection_lost", CONNECTION_LOST_TEXT);
  }
  return session.request(method, params);
}
