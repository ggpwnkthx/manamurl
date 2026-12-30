import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { HelloRefused } from "../../shared/link/catalog";
import type { HelloAnswer } from "../../shared/link/schemas";
import type { LinkHandlers } from "../../shared/link/session";
import type { StateChanges } from "../../shared/link/state-event";
import {
  ABSENT,
  type Found,
  failure,
  found,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { ByteProcess } from "../transport/host-command";
import {
  notAvailable,
  type SupervisorRequestHandler,
  supervisorHandlers,
} from "../transport/supervisor-requests";
import { type LinkStatus, WorkspaceLink } from "../transport/workspace-link";

const CONNECT_LIMIT_MS = 60000; // addition to the specification LFC-3
const SERVICE_TEXT_LIMIT = 64; // Q-126
const NO_ANSWER_TEXT = "The supervisor did not answer the hello request."; // Q-125

export type WorkspaceLinksDeps = {
  clock: Clock;
  open: (workspaceId: string) => Outcome<ByteProcess>;
  handle?: SupervisorRequestHandler;
  controllerId?: string;
};

type Entry = {
  readonly link: WorkspaceLink;
  opened: boolean;
  closing: boolean;
};

type EndListener = (workspaceId: string, cause: string) => void;
type StatusListener = (workspaceId: string, status: LinkStatus) => void;
type StateEventListener = (workspaceId: string, name: string, changes: StateChanges) => void;
type RefusalListener = (
  workspaceId: string,
  owner: { controllerId: string; controllerName: string } | null,
) => void;

function ownershipEventOwner(
  data: unknown,
): { controllerId: string; controllerName: string } | null {
  if (typeof data !== "object" || data === null || !("owner" in data)) {
    return null;
  }
  const owner = (data as { owner?: unknown }).owner;
  if (typeof owner !== "object" || owner === null) {
    return null;
  }
  const record = owner as { controllerId?: unknown; controllerName?: unknown };
  if (typeof record.controllerId !== "string" || typeof record.controllerName !== "string") {
    return null;
  }
  return { controllerId: record.controllerId, controllerName: record.controllerName };
}

function cleanCause(cause: string): string {
  return stripControlCharacters(outsideText(cause, "service")).slice(0, SERVICE_TEXT_LIMIT);
}

function ownerText(refused: HelloRefused | undefined): string {
  const name = refused?.owner?.controllerName;
  return name === undefined ? "The owner is not known." : cleanCause(name);
}

function endedProcess(cause: string): ByteProcess {
  let delivered = false;
  let endHandler: ((endCause: string) => void) | undefined;
  return {
    write(): void {},
    onBytes(): void {},
    onEnd(run: (endCause: string) => void): void {
      endHandler = run;
      queueMicrotask(() => {
        if (delivered || endHandler === undefined) {
          return;
        }
        delivered = true;
        endHandler(cause);
      });
    },
    kill(): void {},
  };
}

export class WorkspaceLinks {
  private readonly deps: WorkspaceLinksDeps;
  private readonly entries = new Map<string, Entry>();
  private readonly endListeners = new Set<EndListener>();
  private readonly statusListeners = new Set<StatusListener>();
  private readonly stateEventListeners = new Set<StateEventListener>();
  private readonly refusalListeners = new Set<RefusalListener>();
  private readonly refusals = new Map<string, HelloRefused>();

  constructor(deps: WorkspaceLinksDeps) {
    this.deps = deps;
  }

  get(workspaceId: string): Found<WorkspaceLink> {
    const entry = this.entries.get(workspaceId);
    return entry === undefined ? ABSENT : found(entry.link);
  }

  refusal(workspaceId: string): Found<HelloRefused> {
    const refused = this.refusals.get(workspaceId);
    return refused === undefined ? ABSENT : found(refused);
  }

  async connect(workspaceId: string): Promise<Outcome<HelloAnswer, "not_owner">> {
    let entry = this.entries.get(workspaceId);
    if (entry === undefined) {
      const opened = this.deps.open(workspaceId);
      switch (opened.kind) {
        case "success":
          break;
        case "failure":
        case "unknown":
          return unknown("no_answer", cleanCause(opened.message));
        default:
          return assertNever(opened);
      }
      const process = opened.value;
      let firstOpen = true;
      const handlers: LinkHandlers = {};
      const link = new WorkspaceLink({
        clock: this.deps.clock,
        handlers,
        onEvent: (name, data) => {
          if (name === "ownership") {
            this.notifyRefusal(workspaceId, ownershipEventOwner(data));
          }
        },
        ...(this.deps.controllerId === undefined ? {} : { controllerId: this.deps.controllerId }),
        open: () => {
          if (firstOpen) {
            firstOpen = false;
            return process;
          }
          const next = this.deps.open(workspaceId);
          switch (next.kind) {
            case "success":
              return next.value;
            case "failure":
            case "unknown":
              return endedProcess(cleanCause(next.message));
            default:
              return assertNever(next);
          }
        },
      });
      Object.assign(
        handlers,
        supervisorHandlers(workspaceId, this.deps.handle ?? notAvailable, link.forwards),
      );
      const created: Entry = { link, opened: false, closing: false };
      entry = created;
      link.onStateEvent((name, changes) => {
        this.notifyStateEvent(workspaceId, name, changes);
      });
      link.onStatusChange((status) => {
        this.trackRefusal(workspaceId, status);
        if (status.state === "refused" && status.refused !== undefined) {
          this.notifyRefusal(workspaceId, status.refused.owner);
        }
        this.handleStatus(workspaceId, created, status);
        this.notifyStatus(workspaceId, status);
      });
      this.entries.set(workspaceId, created);
    }

    const current = entry;
    const existing = current.link.status();
    if (existing.state === "open" && existing.hello !== undefined) {
      return success(existing.hello);
    }
    if (existing.state === "refused") {
      this.close(workspaceId);
      return failure("not_owner", ownerText(existing.refused ?? this.refusals.get(workspaceId)));
    }

    const answer = new Promise<Outcome<HelloAnswer, "not_owner">>((resolve) => {
      let settled = false;
      let unsubscribe: () => void = () => {};
      let cancelTimer: () => void = () => {};
      const finish = (result: Outcome<HelloAnswer, "not_owner">): void => {
        if (settled) {
          return;
        }
        settled = true;
        cancelTimer();
        unsubscribe();
        resolve(result);
      };
      cancelTimer = this.deps.clock.after(CONNECT_LIMIT_MS, () => {
        this.close(workspaceId);
        finish(unknown("no_answer", NO_ANSWER_TEXT));
      });
      unsubscribe = current.link.onStatusChange((status) => {
        if (status.state === "open" && status.hello !== undefined) {
          finish(success(status.hello));
          return;
        }
        if (status.state === "refused") {
          const refused = status.refused ?? this.refusals.get(workspaceId);
          this.close(workspaceId);
          finish(failure("not_owner", ownerText(refused)));
          return;
        }
        if (status.state === "down") {
          const cause = cleanCause(status.cause ?? "");
          this.close(workspaceId);
          finish(unknown("no_answer", cause));
        }
      });
      current.link.start();
      const status = current.link.status();
      if (status.state === "open" && status.hello !== undefined) {
        finish(success(status.hello));
      } else if (status.state === "refused") {
        const refused = status.refused ?? this.refusals.get(workspaceId);
        this.close(workspaceId);
        finish(failure("not_owner", ownerText(refused)));
      } else if (status.state === "down") {
        const cause = cleanCause(status.cause ?? "");
        this.close(workspaceId);
        finish(unknown("no_answer", cause));
      }
    });
    return answer;
  }

  close(workspaceId: string): void {
    const entry = this.entries.get(workspaceId);
    if (entry === undefined) {
      return;
    }
    entry.closing = true;
    this.entries.delete(workspaceId);
    entry.link.close();
  }

  onEnd(run: EndListener): () => void {
    this.endListeners.add(run);
    return () => {
      this.endListeners.delete(run);
    };
  }

  onStatus(run: StatusListener): () => void {
    this.statusListeners.add(run);
    return () => {
      this.statusListeners.delete(run);
    };
  }

  onStateEvent(run: StateEventListener): () => void {
    this.stateEventListeners.add(run);
    return () => {
      this.stateEventListeners.delete(run);
    };
  }

  onRefusal(run: RefusalListener): () => void {
    this.refusalListeners.add(run);
    return () => {
      this.refusalListeners.delete(run);
    };
  }

  private trackRefusal(workspaceId: string, status: LinkStatus): void {
    if (status.state === "refused" && status.refused !== undefined) {
      this.refusals.set(workspaceId, status.refused);
      return;
    }
    if (status.state === "open" && status.hello?.access !== undefined) {
      this.refusals.delete(workspaceId);
    }
  }

  private notifyStatus(workspaceId: string, status: LinkStatus): void {
    for (const listener of [...this.statusListeners]) {
      try {
        listener(workspaceId, status);
      } catch (error) {
        void error;
      }
    }
  }

  private notifyRefusal(
    workspaceId: string,
    owner: { controllerId: string; controllerName: string } | null,
  ): void {
    for (const listener of [...this.refusalListeners]) {
      try {
        listener(workspaceId, owner);
      } catch (error) {
        void error;
      }
    }
  }

  private notifyStateEvent(workspaceId: string, name: string, changes: StateChanges): void {
    for (const listener of [...this.stateEventListeners]) {
      try {
        listener(workspaceId, name, changes);
      } catch (error) {
        void error;
      }
    }
  }

  private handleStatus(workspaceId: string, entry: Entry, status: LinkStatus): void {
    if (status.state === "open") {
      entry.opened = true;
      return;
    }
    if (status.state === "down") {
      if (!entry.opened || entry.closing) {
        return;
      }
      entry.opened = false;
      const cause = cleanCause(status.cause ?? "");
      for (const listener of [...this.endListeners]) {
        listener(workspaceId, cause);
      }
    }
  }
}
