import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { HelloAnswer } from "../../shared/link/schemas";
import { ABSENT, type Found, found, type Outcome, success, unknown } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { ByteProcess } from "../transport/host-command";
import { type LinkStatus, WorkspaceLink } from "../transport/workspace-link";

const CONNECT_LIMIT_MS = 60000; // addition to the specification LFC-3
const SERVICE_TEXT_LIMIT = 64; // Q-126
const NO_ANSWER_TEXT = "The supervisor did not answer the hello request."; // Q-125

export type WorkspaceLinksDeps = {
  clock: Clock;
  open: (workspaceId: string) => Outcome<ByteProcess>;
};

type Entry = {
  readonly link: WorkspaceLink;
  opened: boolean;
  closing: boolean;
};

type EndListener = (workspaceId: string, cause: string) => void;

function cleanCause(cause: string): string {
  return stripControlCharacters(outsideText(cause, "service")).slice(0, SERVICE_TEXT_LIMIT);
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

  constructor(deps: WorkspaceLinksDeps) {
    this.deps = deps;
  }

  get(workspaceId: string): Found<WorkspaceLink> {
    const entry = this.entries.get(workspaceId);
    return entry === undefined ? ABSENT : found(entry.link);
  }

  async connect(workspaceId: string): Promise<Outcome<HelloAnswer>> {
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
      const link = new WorkspaceLink({
        clock: this.deps.clock,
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
      const created: Entry = { link, opened: false, closing: false };
      entry = created;
      link.onStatusChange((status) => {
        this.handleStatus(workspaceId, created, status);
      });
      this.entries.set(workspaceId, created);
    }

    const current = entry;
    const existing = current.link.status();
    if (existing.state === "open" && existing.hello !== undefined) {
      return success(existing.hello);
    }

    const answer = new Promise<Outcome<HelloAnswer>>((resolve) => {
      let settled = false;
      let unsubscribe: () => void = () => {};
      let cancelTimer: () => void = () => {};
      const finish = (result: Outcome<HelloAnswer>): void => {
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
          const cause = cleanCause(status.cause ?? "");
          this.close(workspaceId);
          finish(unknown("no_answer", cause));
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
      } else if (status.state === "refused" || status.state === "down") {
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
