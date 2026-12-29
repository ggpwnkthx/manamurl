import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import { systemClock } from "../../shared/clock";
import { success } from "../../shared/outcome";
import { TEST_KIND } from "../../testing/test-kind";
import type { StoreFaults } from "./faults";
import { openStore, type Store } from "./store";

async function openTestStore(stateDirectory: string, faults: StoreFaults): Promise<Store> {
  const opened = await openStore({
    stateDirectory,
    kinds: [TEST_KIND],
    clock: systemClock,
    faults,
  });
  if (opened.kind !== "success") {
    throw new Bug(`store open failed: ${opened.message}`);
  }
  return opened.value;
}

test("STO-2: a refused write keeps the old value also after a new open", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-write-failure-"));
  try {
    const faults: StoreFaults = {};
    const oldValue = { id: "a", text: "old", count: 1 };
    const store = await openTestStore(stateDirectory, faults);
    try {
      const first = await store.put(TEST_KIND, oldValue);
      expect(first.kind).toBe("success");

      faults.refuseCommit = true;
      const refused = await store.put(TEST_KIND, { id: "a", text: "new", count: 2 });
      expect(refused.kind).toBe("failure");

      expect(store.get(TEST_KIND, ["a"])).toEqual({ found: true, item: oldValue });
    } finally {
      await store.close();
    }

    const reopened = await openTestStore(stateDirectory, {});
    try {
      expect(reopened.get(TEST_KIND, ["a"])).toEqual({ found: true, item: oldValue });
    } finally {
      await reopened.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-3: the caller gets the failure with its cause", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-write-failure-"));
  try {
    const faults: StoreFaults = { refuseCommit: true };
    const store = await openTestStore(stateDirectory, faults);
    try {
      const outcome = await store.put(TEST_KIND, { id: "a", text: "new", count: 1 });
      expect(outcome).toEqual({
        kind: "failure",
        reason: "not_writable",
        message: "disk refused the write",
      });
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-3: a write after the close is refused", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-write-failure-"));
  try {
    const store = await openTestStore(stateDirectory, {});
    await store.close();
    const outcome = await store.put(TEST_KIND, { id: "a", text: "new", count: 1 });
    expect(outcome).toEqual({
      kind: "failure",
      reason: "not_writable",
      message: "the store is closed",
    });
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-4: a refused change without a client reaches the listener", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-write-failure-"));
  try {
    const faults: StoreFaults = { refuseCommit: true };
    const store = await openTestStore(stateDirectory, faults);
    try {
      const calls: { message: string; requested: boolean }[] = [];
      const remove = store.onWriteFailure((writeFailure) => {
        calls.push(writeFailure);
      });
      try {
        const outcome = await store.transact(
          (tx) => {
            tx.put(TEST_KIND, { id: "a", text: "new", count: 1 });
            return success(true);
          },
          { requested: false },
        );
        expect(outcome.kind).toBe("failure");
        expect(calls).toEqual([{ message: "disk refused the write", requested: false }]);
      } finally {
        remove();
      }
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
