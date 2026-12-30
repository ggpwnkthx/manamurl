import { expect, test } from "bun:test";
import type { SnapshotEvent, SnapshotResult } from "../shared/link/snapshot-event";
import type { StateEventData } from "../shared/link/state-event";
import { TestClock } from "../testing/test-clock";
import { SnapshotProgress } from "./snapshot-progress";
import { StateEvents } from "./state-events";

function eventOf(data: StateEventData): SnapshotEvent {
  return data.changes.set as unknown as SnapshotEvent;
}

test("LNK-41: progress goes out every 30 seconds", () => {
  const clock = new TestClock(0);
  const sent: StateEventData[] = [];
  const times: number[] = [];
  const events = new StateEvents("0123456789abcdef0123456789abcdef", (_name, data) => {
    sent.push(data);
    times.push(clock.now());
  });
  new SnapshotProgress(clock, events, "snapshot-1");

  for (let step = 0; step < 1200; step++) {
    clock.advance(1000);
  }

  expect(times.length).toBe(41);
  for (let index = 1; index < times.length; index++) {
    expect((times[index] ?? 0) - (times[index - 1] ?? 0)).toBeLessThanOrEqual(30000);
  }
  for (const data of sent) {
    expect(eventOf(data).operation).toBe("snapshot-1");
  }
});

test("LNK-41: the last event has the result", () => {
  const clock = new TestClock(0);
  const sent: StateEventData[] = [];
  const events = new StateEvents("0123456789abcdef0123456789abcdef", (_name, data) => {
    sent.push(data);
  });
  const progress = new SnapshotProgress(clock, events, "snapshot-1");
  progress.examined(120);
  progress.saved(60);
  const result: SnapshotResult = { ok: true, ref: "r", complete: true, omitted: [] };
  progress.finish(result);

  expect(sent.length).toBeGreaterThan(0);
  const last = eventOf(sent[sent.length - 1] as StateEventData);
  expect(last.result).toEqual(result);
  expect(last.bytesExamined).toBe(120);
  expect(last.bytesSaved).toBe(60);

  const countBefore = sent.length;
  clock.advance(60000);
  progress.finish({ ok: false, message: "repeated" });
  progress.examined(100);
  progress.saved(100);
  expect(sent.length).toBe(countBefore);
});
