import { ABSENT, type Found, found } from "../../shared/outcome";

type Running = {
  readonly sequence: string;
  readonly controller: AbortController;
  readonly done: Promise<void>;
};

export class WorkspaceLocks {
  private readonly tails = new Map<string, Promise<void>>();
  private readonly current = new Map<string, Running>();

  run<T>(
    workspaceId: string,
    sequence: string,
    work: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const previous = this.tails.get(workspaceId) ?? Promise.resolve();
    const controller = new AbortController();
    let release: () => void = () => {};
    const done = new Promise<void>((resolve) => {
      release = resolve;
    });

    const result = (async (): Promise<T> => {
      await previous;
      this.current.set(workspaceId, { sequence, controller, done });
      try {
        return await work(controller.signal);
      } finally {
        this.current.delete(workspaceId);
        release();
      }
    })();

    this.tails.set(workspaceId, done);
    void done.then(() => {
      if (this.tails.get(workspaceId) === done) {
        this.tails.delete(workspaceId);
      }
    });
    return result;
  }

  busy(workspaceId: string): Found<string> {
    const active = this.current.get(workspaceId);
    return active === undefined ? ABSENT : found(active.sequence);
  }

  async abort(workspaceId: string, cause: string): Promise<void> {
    const active = this.current.get(workspaceId);
    if (active === undefined) {
      return;
    }
    active.controller.abort(cause);
    await active.done;
  }
}
