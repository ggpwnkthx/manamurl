import { describe, expect, test } from "bun:test";
import type { SnapshotEvent, SnapshotResult } from "../../shared/link/snapshot-event";
import type { StateChanges } from "../../shared/link/state-event";
import type { Outcome } from "../../shared/outcome";
import { TestClock } from "../../testing/test-clock";
import type { SnapshotSource } from "./snapshot-watch";
import { watchSnapshot } from "./snapshot-watch";
import type { LinkStatus } from "./workspace-link";

class FakeSnapshotSource implements SnapshotSource {
  private readonly stateListeners = new Set<(name: string, changes: StateChanges) => void>();
  private readonly statusListeners = new Set<(status: LinkStatus) => void>();

  onStateEvent(listener: (name: string, changes: StateChanges) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  onStatusChange(listener: (status: LinkStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  emitSnapshot(event: SnapshotEvent): void {
    const set: Record<string, unknown> = {
      operation: event.operation,
      bytesExamined: event.bytesExamined,
      bytesSaved: event.bytesSaved,
    };
    if (event.result !== undefined) {
      set.result = event.result;
    }
    const changes: StateChanges = { set, removed: [] };
    for (const listener of [...this.stateListeners]) {
      listener("snapshot", changes);
    }
  }

  emitStatus(status: LinkStatus): void {
    for (const listener of [...this.statusListeners]) {
      listener(status);
    }
  }
}

function track(
  promise: Promise<Outcome<Extract<SnapshotResult, { ok: true }>, "no_progress" | "failed">>,
) {
  let settled = false;
  let result: Outcome<Extract<SnapshotResult, { ok: true }>, "no_progress" | "failed"> | undefined;
  void promise.then((value) => {
    settled = true;
    result = value;
  });
  return {
    settled: () => settled,
    result: () => result,
  };
}

describe("watchSnapshot", () => {
  test("LNK-42: three minutes without more bytes are a failure", async () => {
    const clock = new TestClock(0);
    const source = new FakeSnapshotSource();
    const promise = watchSnapshot(clock, source, "snapshot-op");
    const state = track(promise);

    source.emitSnapshot({ operation: "snapshot-op", bytesExamined: 100, bytesSaved: 50 });
    for (let index = 0; index < 5; index += 1) {
      clock.advance(30_000);
      source.emitSnapshot({ operation: "snapshot-op", bytesExamined: 100, bytesSaved: 50 });
    }
    clock.advance(29_999);
    await Promise.resolve();
    expect(state.settled()).toBe(false);
    expect(clock.now()).toBe(179_999);

    clock.advance(1);
    const result = await promise;
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("no_progress");
      expect(result.message).toBe("The snapshot had no progress for 3 minutes.");
    }
  });

  test("LNK-42: a slow snapshot continues", async () => {
    const clock = new TestClock(0);
    const source = new FakeSnapshotSource();
    const promise = watchSnapshot(clock, source, "snapshot-op");

    let saved = 0;
    const totalMs = 20 * 60 * 1000;
    for (let elapsed = 170_000; elapsed < totalMs; elapsed += 170_000) {
      clock.advance(170_000);
      saved += 1;
      source.emitSnapshot({
        operation: "snapshot-op",
        bytesExamined: saved * 100,
        bytesSaved: saved * 50,
      });
    }
    clock.advance(totalMs - clock.now());
    source.emitSnapshot({
      operation: "snapshot-op",
      bytesExamined: saved * 100,
      bytesSaved: saved * 50,
      result: { ok: true, ref: "snapshot-ref-1", complete: true, omitted: [] },
    });

    const result = await promise;
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.ref).toBe("snapshot-ref-1");
    }
  });

  test("LNK-42: a closed link does not count as no progress", async () => {
    const clock = new TestClock(0);
    const source = new FakeSnapshotSource();
    const promise = watchSnapshot(clock, source, "snapshot-op");
    const state = track(promise);

    source.emitStatus({ state: "down" });
    clock.advance(5 * 60 * 1000);
    await Promise.resolve();
    expect(state.settled()).toBe(false);

    source.emitStatus({ state: "open" });
    clock.advance(30_000);
    source.emitSnapshot({ operation: "snapshot-op", bytesExamined: 20, bytesSaved: 10 });
    clock.advance(30_000);
    source.emitSnapshot({
      operation: "snapshot-op",
      bytesExamined: 20,
      bytesSaved: 10,
      result: { ok: true, ref: "snapshot-ref-2", complete: true, omitted: [] },
    });

    const result = await promise;
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.ref).toBe("snapshot-ref-2");
    }
  });
});
