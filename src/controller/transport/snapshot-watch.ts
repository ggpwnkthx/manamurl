import type { Clock } from "../../shared/clock";
import type { SnapshotResult } from "../../shared/link/snapshot-event";
import { snapshotEventSchema } from "../../shared/link/snapshot-event";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { WorkspaceLink } from "./workspace-link";

export type SnapshotSource = Pick<WorkspaceLink, "onStateEvent" | "onStatusChange">;

export const NO_PROGRESS_LIMIT_MS = 180000; // LNK-42

const SERVICE_TEXT_LIMIT = 64;
const NO_PROGRESS_TEXT = "The snapshot had no progress for 3 minutes.";
const CONNECTION_LOST_TEXT = "the link is closed before the snapshot ended";

type SuccessfulSnapshot = Extract<SnapshotResult, { ok: true }>;

function cleanServiceText(text: string): string {
  return stripControlCharacters(outsideText(text, "service")).slice(0, SERVICE_TEXT_LIMIT);
}

export function watchSnapshot(
  clock: Clock,
  link: SnapshotSource,
  operation: string,
): Promise<Outcome<SuccessfulSnapshot, "no_progress" | "failed">> {
  return new Promise((resolve) => {
    let finished = false;
    let timerCancel: (() => void) | undefined;
    let timerActive = true;
    let lastExamined = 0;
    let lastSaved = 0;
    let removeStateListener: () => void = () => {};
    let removeStatusListener: () => void = () => {};

    const cancelTimer = (): void => {
      const cancel = timerCancel;
      timerCancel = undefined;
      cancel?.();
    };

    const finish = (result: Outcome<SuccessfulSnapshot, "no_progress" | "failed">): void => {
      if (finished) {
        return;
      }
      finished = true;
      cancelTimer();
      removeStateListener();
      removeStatusListener();
      resolve(result);
    };

    const armTimer = (): void => {
      cancelTimer();
      if (finished || !timerActive) {
        return;
      }
      timerCancel = clock.after(NO_PROGRESS_LIMIT_MS, () => {
        timerCancel = undefined;
        finish(failure("no_progress", NO_PROGRESS_TEXT));
      });
    };

    removeStateListener = link.onStateEvent((name, changes) => {
      if (finished || name !== "snapshot") {
        return;
      }
      const parsed = snapshotEventSchema.safeParse(changes.set);
      if (!parsed.success) {
        return;
      }
      const event = parsed.data;
      if (event.operation !== operation) {
        return;
      }
      if (event.result !== undefined) {
        if (event.result.ok) {
          finish(success(event.result));
        } else {
          finish(failure("failed", cleanServiceText(event.result.message)));
        }
        return;
      }
      if (event.bytesExamined <= lastExamined && event.bytesSaved <= lastSaved) {
        return;
      }
      if (event.bytesExamined > lastExamined) {
        lastExamined = event.bytesExamined;
      }
      if (event.bytesSaved > lastSaved) {
        lastSaved = event.bytesSaved;
      }
      if (timerActive) {
        armTimer();
      }
    });

    removeStatusListener = link.onStatusChange((status) => {
      if (finished) {
        return;
      }
      if (status.state === "open") {
        timerActive = true;
        armTimer();
        return;
      }
      timerActive = false;
      cancelTimer();
      if (status.state === "refused" || status.state === "closed") {
        finish(unknown("connection_lost", CONNECTION_LOST_TEXT));
      }
    });

    if (!finished) {
      armTimer();
    }
  });
}
