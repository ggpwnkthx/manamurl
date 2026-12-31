import { chmod, lstat, mkdir, unlink } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { dirname, join } from "node:path";
import { assertNever, Bug } from "../shared/bug";
import type { Clock } from "../shared/clock";
import { ForwardTable } from "../shared/forward-channel";
import type { IdSource } from "../shared/id-source";
import type { LinkCatalogEntry, RepositoryInit } from "../shared/link/catalog";
import type { Frame } from "../shared/link/frames";
import { PROTOCOL } from "../shared/link/protocol";
import type { HelloAnswer } from "../shared/link/schemas";
import { type LinkHandlers, LinkSession, type RequestReason } from "../shared/link/session";
import { NESTED_ENGINE_ADDRESS } from "../shared/nested-engine";
import { ABSENT, failure, found, type Outcome, success, unknown } from "../shared/outcome";
import { waitForEngine } from "./engine-wait";
import { fileHandlers } from "./files";
import { tcpOpenHandler } from "./forward";
import { startGuestSocket } from "./guest-socket";
import { type OperationRecord, openOperationRecord } from "./operation-record";
import { OwnerGate, readOwnerFile } from "./owner-gate";
import { examineRepositoryInit, initRepository } from "./repository-init";
import { runRecordedChange } from "./run-recorded-change";
import { SessionGuard } from "./session-guard";
import { StateEvents } from "./state-events";
import { supervisorLog } from "./supervisor-log";
import { typeInput } from "./terminal-input";
import { Terminals } from "./terminals";
import { nameHandlers } from "./workspace-name";

const LISTEN_FAILURE_TEXT = "the supervisor cannot listen on its socket";
const CONNECTION_LOST_TEXT = "the controller is not connected";
const UNKNOWN_FIELD_TEXT = "not_known";
const OWNERSHIP_CHECK_MS = 10000; // STO-50 (addition to the specification)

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
  ownerFile?: string;
  workspaceRoot?: string;
};

export const SUPERVISOR_FUNCTIONS: {
  supports: readonly string[];
  needs: readonly string[];
} = {
  supports: ["tcp.confirm", "file.version", "engine.details"],
  needs: [],
};

export type Supervisor = {
  instance: string;
  session(): LinkSession | undefined;
  stop(): Promise<void>;
};

type SupervisorInternals = {
  ownerSession(): Promise<LinkSession | undefined>;
};

const supervisorInternals = new WeakMap<Supervisor, SupervisorInternals>();

type Connection = {
  readonly socket: Socket;
  readonly session: LinkSession;
  readonly forwardTable: ForwardTable;
  readonly access: { controllerId: string | undefined; mode: "owner" | "none" };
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
  const ownerFile = deps.ownerFile;
  const ownerGate =
    ownerFile === undefined ? undefined : new OwnerGate(() => readOwnerFile(ownerFile));
  const openedRecord = openOperationRecord(recordPath, deps.clock);
  if (openedRecord.kind !== "success") {
    return openedRecord;
  }
  const record = openedRecord.value;
  const names = nameHandlers(join(dirname(recordPath), "workspace-name"), record);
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
  let cancelOwnershipCheck: (() => void) | undefined;
  const stateEvents = new StateEvents(instance, (name, data) => {
    for (const connection of [...connections]) {
      if (!connection.closed && connection.access.mode === "owner") {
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

  const closeLostOwnership = (
    owner: { controllerId: string; controllerName: string } | null,
  ): void => {
    for (const connection of [...connections]) {
      if (connection.closed || !connection.hasHello || connection.access.mode !== "owner") {
        continue;
      }
      if (owner !== null && connection.access.controllerId === owner.controllerId) {
        continue;
      }
      connection.session.notify("ownership", { owner });
      closeConnection(connection, false);
    }
  };

  const checkOwnership = async (): Promise<void> => {
    if (ownerGate === undefined || stopped) {
      return;
    }
    const record = await ownerGate.owner();
    if (stopped) {
      return;
    }
    switch (record.kind) {
      case "failure":
      case "unknown":
        return;
      case "success": {
        const owner = record.value.found
          ? {
              controllerId: record.value.item.controllerId,
              controllerName: record.value.item.controllerName,
            }
          : null;
        closeLostOwnership(owner);
        return;
      }
      default:
        return assertNever(record);
    }
  };

  const scheduleOwnershipCheck = (): void => {
    if (stopped || ownerGate === undefined) {
      return;
    }
    cancelOwnershipCheck = deps.clock.after(OWNERSHIP_CHECK_MS, () => {
      cancelOwnershipCheck = undefined;
      void checkOwnership().catch((error) => {
        reportError(error);
      });
      scheduleOwnershipCheck();
    });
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
    const workspaceName = names.name();
    if (workspaceName !== undefined) {
      answer.name = workspaceName;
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
      ...names.handlers,
    };
    const forwardTable = new ForwardTable((frame) => {
      const sent = session.sendData(frame);
      if (sent.kind === "failure") {
        reportError(sent.message);
      }
    });
    let waitingForDrain = false;
    const drainListeners = new Set<() => void>();
    const accessState: Connection["access"] = {
      controllerId: undefined,
      mode: ownerGate === undefined ? "owner" : "none",
    };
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
      ...(ownerGate === undefined
        ? {}
        : {
            requestGate: async (): Promise<Outcome<true, string>> => {
              const checked = await ownerGate.check(accessState.controllerId);
              switch (checked.kind) {
                case "success":
                  return success(true);
                case "failure":
                  return failure(checked.reason, checked.message);
                case "unknown":
                  return failure("not_owner", "not_owner: not known");
                default:
                  return assertNever(checked);
              }
            },
          }),
    });

    const connection: Connection = {
      socket,
      session,
      forwardTable,
      access: accessState,
      hasHello: false,
      closed: false,
    };
    terminalsPart?.useLinkOutput(session, {
      write(channel, bytes) {
        if (connection.access.mode !== "owner") {
          return true;
        }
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
      const hello = params as { supports?: unknown; controllerId?: unknown };
      const supports = Array.isArray(hello.supports)
        ? hello.supports.filter((name): name is string => typeof name === "string")
        : [];
      const controllerId = typeof hello.controllerId === "string" ? hello.controllerId : undefined;
      accessState.controllerId = controllerId;
      if (ownerGate !== undefined) {
        const checked = await ownerGate.check(controllerId);
        if (checked.kind !== "success") {
          accessState.mode = "none";
          connection.hasHello = true;
          const readOwner = await ownerGate.owner();
          let ownerInfo: { controllerId: string; controllerName: string } | null = null;
          if (readOwner.kind === "success" && readOwner.value.found) {
            ownerInfo = {
              controllerId: readOwner.value.item.controllerId,
              controllerName: readOwner.value.item.controllerName,
            };
          }
          const ownerId = ownerInfo === null ? undefined : ownerInfo.controllerId;
          const ownerConnected =
            ownerId !== undefined &&
            [...connections].some(
              (item) =>
                !item.closed &&
                item.hasHello &&
                item.access.mode === "owner" &&
                item.access.controllerId === ownerId,
            );
          return success({
            access: "none",
            protocol: PROTOCOL.newest.version,
            owner: ownerInfo,
            ownerConnected,
          });
        }
        accessState.mode = "owner";
      }
      session.setPeerFunctions(supports);
      forwardTable.setConfirms(supports.includes("tcp.confirm"));
      connection.hasHello = true;
      const answer = await buildHello();
      if (ownerGate !== undefined) {
        answer.access = "owner";
        const readOwner = await ownerGate.owner();
        if (readOwner.kind === "success" && readOwner.value.found) {
          closeLostOwnership({
            controllerId: readOwner.value.item.controllerId,
            controllerName: readOwner.value.item.controllerName,
          });
        }
      }
      return success(answer);
    };
    handlers.ping = async () => success("pong");
    handlers["engine.wait"] = async (rawParams) => {
      const params = rawParams as { details?: true };
      const result = await waitForEngine(deps.clock, NESTED_ENGINE_ADDRESS);
      if (params.details === true) {
        return success(result);
      }
      return success(result.ready);
    };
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
  scheduleOwnershipCheck();

  const currentSession = (): LinkSession | undefined => {
    if (stopped) {
      return undefined;
    }
    for (const connection of [...connections].reverse()) {
      if (!connection.closed && connection.hasHello && connection.access.mode === "owner") {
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
    cancelOwnershipCheck?.();
    cancelOwnershipCheck = undefined;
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

  const supervisor: Supervisor = {
    instance,
    session: currentSession,
    stop,
  };
  supervisorInternals.set(supervisor, {
    async ownerSession(): Promise<LinkSession | undefined> {
      if (stopped) {
        return undefined;
      }
      for (const connection of [...connections].reverse()) {
        if (connection.closed || !connection.hasHello || connection.access.mode !== "owner") {
          continue;
        }
        if (ownerGate === undefined) {
          return connection.session;
        }
        const checked = await ownerGate.check(connection.access.controllerId);
        switch (checked.kind) {
          case "success":
            return connection.session;
          case "failure":
          case "unknown":
            break;
          default:
            return assertNever(checked);
        }
      }
      return undefined;
    },
  });
  return success(supervisor);
}

export async function requestController(
  supervisor: Supervisor,
  method: string,
  params: unknown,
): Promise<Outcome<unknown, RequestReason>> {
  const internals = supervisorInternals.get(supervisor);
  const session = internals === undefined ? supervisor.session() : await internals.ownerSession();
  if (session === undefined) {
    return unknown("connection_lost", CONNECTION_LOST_TEXT);
  }
  return session.request(method, params);
}
