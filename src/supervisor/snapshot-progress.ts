import type { Clock } from "../shared/clock";
import type { SnapshotResult } from "../shared/link/snapshot-event";
import type { StateEvents } from "./state-events";

export const PROGRESS_INTERVAL_MS = 30000; // LNK-41

export class SnapshotProgress {
  private readonly clock: Clock;
  private readonly events: StateEvents;
  private readonly operation: string;
  private bytesExamined = 0;
  private bytesSaved = 0;
  private finished = false;
  private stopTimer: (() => void) | undefined;

  constructor(clock: Clock, events: StateEvents, operation: string) {
    this.clock = clock;
    this.events = events;
    this.operation = operation;
    this.emit();
    this.schedule();
  }

  examined(bytes: number): void {
    if (this.finished) {
      return;
    }
    this.bytesExamined += bytes;
  }

  saved(bytes: number): void {
    if (this.finished) {
      return;
    }
    this.bytesSaved += bytes;
  }

  finish(result: SnapshotResult): void {
    if (this.finished) {
      return;
    }
    this.finished = true;
    this.stopTimer?.();
    this.stopTimer = undefined;
    this.emit(result);
  }

  private schedule(): void {
    this.stopTimer = this.clock.after(PROGRESS_INTERVAL_MS, () => {
      if (this.finished) {
        return;
      }
      this.emit();
      this.schedule();
    });
  }

  private emit(result?: SnapshotResult): void {
    const fields: Record<string, unknown> = {
      operation: this.operation,
      bytesExamined: this.bytesExamined,
      bytesSaved: this.bytesSaved,
    };
    if (result !== undefined) {
      fields.result = result;
    }
    this.events.announce("snapshot", fields);
  }
}
