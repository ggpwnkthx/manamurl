import type { Clock } from "../../shared/clock";
import type { HostStatus } from "./host-state";

export const CHECK_INTERVAL_MS = 45000; // ENG-25

export function startCheckLoop(deps: {
  clock: Clock;
  check: () => Promise<HostStatus>;
  examine: () => Promise<HostStatus>;
  onStatus: (status: HostStatus) => void;
}): { stop(): void } {
  let stopped = false;
  let cancelTimer: (() => void) | undefined;
  let state: HostStatus["state"] = "connecting";

  const scheduleNext = (startedAt: number): void => {
    if (stopped) {
      return;
    }
    const elapsed = deps.clock.now() - startedAt;
    if (elapsed >= CHECK_INTERVAL_MS) {
      void runOnce();
      return;
    }
    cancelTimer = deps.clock.after(CHECK_INTERVAL_MS - elapsed, () => {
      cancelTimer = undefined;
      void runOnce();
    });
  };

  const runOnce = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    const startedAt = deps.clock.now();
    let next: HostStatus;
    if (state === "online") {
      next = await deps.check();
      if (stopped) {
        return;
      }
    } else {
      const examined = await deps.examine();
      if (stopped) {
        return;
      }
      if (examined.state !== "online") {
        state = examined.state;
        deps.onStatus(examined);
        if (stopped) {
          return;
        }
        scheduleNext(startedAt);
        return;
      }
      const connecting: HostStatus = { ...examined, state: "connecting" };
      state = "connecting";
      deps.onStatus(connecting);
      if (stopped) {
        return;
      }
      next = await deps.check();
      if (stopped) {
        return;
      }
    }
    state = next.state;
    deps.onStatus(next);
    if (stopped) {
      return;
    }
    scheduleNext(startedAt);
  };

  void runOnce();

  return {
    stop() {
      if (stopped) {
        return;
      }
      stopped = true;
      if (cancelTimer !== undefined) {
        cancelTimer();
        cancelTimer = undefined;
      }
    },
  };
}
