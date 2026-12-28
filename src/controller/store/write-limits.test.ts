import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import { systemClock } from "../../shared/clock";
import { pauseWriter } from "../../testing/pause-writer";
import { TestClock } from "../../testing/test-clock";
import { TEST_KIND } from "../../testing/test-kind";
import type { StoreFaults } from "./faults";
import {
  openStore,
  type Store,
  type StoreOptions,
  WRITE_BLOCK_LIMIT_MS,
  WRITE_TIME_LIMIT_MS,
} from "./store";

const TEMP_ROOT = existsSync("/tmp") ? "/tmp" : tmpdir();

async function openOk(options: StoreOptions): Promise<Store> {
  const opened = await openStore(options);
  if (opened.kind !== "success") {
    throw new Bug(`store did not open: ${opened.kind}`);
  }
  return opened.value;
}

// The verification of STO-28 asks for 1,000 writes with a delay of 20 ms: that is 20 s. The usual
// run does 100 writes (2 s). With MANAMURL_TEST_FULL=1, as in the workflow check.yml, it does 1,000.
const STO_28_WRITES = process.env.MANAMURL_TEST_FULL === "1" ? 1000 : 100;

test("STO-28: a slow disk does not block other work", async () => {
  // This test measures real time on purpose (conventions section 6.2):
  // it is the only test of this file that does.
  const stateDirectory = await mkdtemp(join(TEMP_ROOT, "manamurl-write-limits-"));
  const faults: StoreFaults = { delayMs: 20 };
  let store: Store | null = null;
  try {
    store = await openOk({
      stateDirectory,
      kinds: [TEST_KIND],
      clock: systemClock,
      faults,
    });

    // A write that blocks the other work would give one gap of 20 ms or more for each write.
    // The scheduler of a busy machine gives a few gaps above the limit that no write causes, and
    // the test cannot tell the two apart for one gap. So it permits 1 gap above the limit for
    // each 100 writes.
    let measuring = true;
    let aboveLimit = 0;
    let last = performance.now();
    const measure = (): void => {
      const now = performance.now();
      const gap = now - last;
      if (gap > WRITE_BLOCK_LIMIT_MS) {
        aboveLimit += 1;
      }
      last = now;
      if (measuring) {
        setImmediate(measure);
      }
    };
    setImmediate(measure);

    for (let index = 0; index < STO_28_WRITES; index++) {
      const result = await store.put(TEST_KIND, {
        id: `record-${index}`,
        text: "value",
        count: index,
      });
      if (result.kind !== "success") {
        throw new Bug(`put failed: ${result.kind}`);
      }
    }
    measuring = false;
    expect(aboveLimit).toBeLessThanOrEqual(STO_28_WRITES / 100);
  } finally {
    if (store !== null) {
      await store.close();
    }
    await rm(stateDirectory, { recursive: true, force: true });
  }
}, 60000);

test("STO-29: a write paused for more than 5 seconds fails", async () => {
  const stateDirectory = await mkdtemp(join(TEMP_ROOT, "manamurl-write-limits-"));
  const clock = new TestClock(0);
  const faults: StoreFaults = {};
  try {
    const store = await openOk({
      stateDirectory,
      kinds: [TEST_KIND],
      clock,
      faults,
    });
    try {
      const initial = await store.put(TEST_KIND, { id: "a", text: "old", count: 1 });
      if (initial.kind !== "success") {
        throw new Bug(`initial put failed: ${initial.kind}`);
      }
      const pauser = pauseWriter(faults);
      try {
        const pending = store.put(TEST_KIND, { id: "a", text: "new", count: 2 });
        await pauser.waiting();
        clock.advance(WRITE_TIME_LIMIT_MS);
        const result = await pending;
        if (result.kind !== "failure") {
          throw new Bug(`expected failure, got ${result.kind}`);
        }
        expect(result.reason).toBe("write_timeout");
      } finally {
        pauser.release();
      }
    } finally {
      await store.close();
    }

    const reopened = await openOk({
      stateDirectory,
      kinds: [TEST_KIND],
      clock: new TestClock(0),
    });
    try {
      const record = reopened.get(TEST_KIND, ["a"]);
      expect(record.found).toBe(true);
      if (record.found) {
        expect(record.item).toEqual({ id: "a", text: "old", count: 1 });
      }
    } finally {
      await reopened.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-29: a write under the limit succeeds", async () => {
  const stateDirectory = await mkdtemp(join(TEMP_ROOT, "manamurl-write-limits-"));
  const clock = new TestClock(0);
  const faults: StoreFaults = {};
  try {
    const store = await openOk({
      stateDirectory,
      kinds: [TEST_KIND],
      clock,
      faults,
    });
    try {
      const initial = await store.put(TEST_KIND, { id: "a", text: "old", count: 1 });
      if (initial.kind !== "success") {
        throw new Bug(`initial put failed: ${initial.kind}`);
      }
      const pauser = pauseWriter(faults);
      try {
        const pending = store.put(TEST_KIND, { id: "a", text: "new", count: 2 });
        await pauser.waiting();
        clock.advance(WRITE_TIME_LIMIT_MS - 1);
        pauser.release();
        const result = await pending;
        if (result.kind !== "success") {
          throw new Bug(`expected success, got ${result.kind}`);
        }
      } finally {
        pauser.release();
      }
    } finally {
      await store.close();
    }

    const reopened = await openOk({
      stateDirectory,
      kinds: [TEST_KIND],
      clock: new TestClock(0),
    });
    try {
      const record = reopened.get(TEST_KIND, ["a"]);
      expect(record.found).toBe(true);
      if (record.found) {
        expect(record.item).toEqual({ id: "a", text: "new", count: 2 });
      }
    } finally {
      await reopened.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
