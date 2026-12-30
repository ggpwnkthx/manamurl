export const TERMINAL_QUEUE_LIMIT_BYTES = 1048576; // addition to the specification

type TerminalOutputDeps = {
  write(bytes: Uint8Array): boolean;
  lagged(): void;
};

export class TerminalOutput {
  private readonly write: (bytes: Uint8Array) => boolean;
  private readonly lagged: () => void;
  private queue: Uint8Array[] = [];
  private queuedBytes = 0;
  private waiting = false;
  private dropped = false;

  constructor(deps: TerminalOutputDeps) {
    this.write = deps.write;
    this.lagged = deps.lagged;
  }

  push(bytes: Uint8Array): void {
    if (this.dropped) {
      return;
    }
    if (this.waiting) {
      const copy = bytes.slice();
      this.queue.push(copy);
      this.queuedBytes += copy.length;
      if (this.queuedBytes > TERMINAL_QUEUE_LIMIT_BYTES) {
        this.queue = [];
        this.queuedBytes = 0;
        this.dropped = true;
        this.lagged();
      }
      return;
    }
    if (!this.write(bytes)) {
      this.waiting = true;
    }
  }

  drained(): void {
    if (this.dropped || !this.waiting) {
      return;
    }
    while (this.queue.length > 0) {
      const next = this.queue.shift();
      if (next === undefined) {
        break;
      }
      this.queuedBytes -= next.length;
      if (!this.write(next)) {
        return;
      }
    }
    this.waiting = false;
  }
}
