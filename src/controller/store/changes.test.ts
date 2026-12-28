import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { systemClock } from "../../shared/clock";
import { defineKind } from "../../shared/records/record-kind";
import { TEST_KIND, TEST_REMOVAL_KIND } from "../../testing/test-kind";
import { moveToPosition, removeWithRecord } from "./changes";
import type { StoreFaults } from "./faults";
import { openStore } from "./store";

const QUEUE_KIND = defineKind({
  name: "queue_entry",
  schema: z.strictObject({
    id: z.string(),
    queue: z.string(),
    position: z.number(),
  }),
  key: (value) => [value.id],
});

const CHILD_SCRIPT = fileURLToPath(new URL("../../testing/store-child.ts", import.meta.url));

async function tempDirectory(): Promise<string> {
  return mkdtemp(join(tmpdir(), "manamurl-changes-"));
}

async function open(stateDirectory: string, faults?: StoreFaults) {
  const opened = await openStore({
    stateDirectory,
    kinds: [QUEUE_KIND, TEST_KIND, TEST_REMOVAL_KIND],
    clock: systemClock,
    ...(faults === undefined ? {} : { faults }),
  });
  if (opened.kind !== "success") {
    throw new Error(`the store did not open: ${opened.kind}`);
  }
  return opened.value;
}

async function putQueueEntries(store: Awaited<ReturnType<typeof open>>): Promise<void> {
  for (let index = 0; index < 10; index++) {
    const written = await store.put(QUEUE_KIND, {
      id: `e${index}`,
      queue: "q1",
      position: index,
    });
    if (written.kind !== "success") {
      throw new Error(`the entry was not written: ${written.kind}`);
    }
  }
}

async function queueSequence(store: Awaited<ReturnType<typeof open>>) {
  return store
    .list(QUEUE_KIND)
    .map((record) => record.value)
    .sort((left, right) => left.position - right.position)
    .map((value) => ({ id: value.id, position: value.position }));
}

const OLD_SEQUENCE = Array.from({ length: 10 }, (_, index) => ({
  id: `e${index}`,
  position: index,
}));

const NEW_SEQUENCE = ["e0", "e8", "e1", "e2", "e3", "e4", "e5", "e6", "e7", "e9"].map(
  (id, position) => ({ id, position }),
);

test("STO-8: a move saves all new positions in one change", async () => {
  const stateDirectory = await tempDirectory();
  try {
    const store = await open(stateDirectory);
    await putQueueEntries(store);

    const moved = await moveToPosition(
      store,
      QUEUE_KIND,
      (value) => value.queue === "q1",
      ["e8"],
      1,
    );
    expect(moved.kind).toBe("success");
    if (moved.kind !== "success") {
      throw new Error("the move did not succeed");
    }
    expect(moved.value.changes.length).toBe(8);
    expect(await queueSequence(store)).toEqual(NEW_SEQUENCE);

    await store.close();
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-8: a failed fifth write keeps the old sequence", async () => {
  const stateDirectory = await tempDirectory();
  try {
    const first = await open(stateDirectory);
    await putQueueEntries(first);
    await first.close();

    const store = await open(stateDirectory, { failAtWrite: 5 });
    const moved = await moveToPosition(
      store,
      QUEUE_KIND,
      (value) => value.queue === "q1",
      ["e8"],
      1,
    );
    expect(moved.kind).toBe("failure");
    if (moved.kind !== "failure") {
      throw new Error("the move did not fail");
    }
    expect(moved.reason).toBe("not_writable");
    expect(await queueSequence(store)).toEqual(OLD_SEQUENCE);
    await store.close();

    const reopened = await open(stateDirectory);
    expect(await queueSequence(reopened)).toEqual(OLD_SEQUENCE);
    await reopened.close();
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-9: a removal leaves no record of the object", async () => {
  const stateDirectory = await tempDirectory();
  try {
    const store = await open(stateDirectory);
    for (const [index, id] of ["a", "b", "c"].entries()) {
      const written = await store.put(TEST_KIND, { id, text: "old", count: index });
      expect(written.kind).toBe("success");
    }
    const keys = ["a", "b", "c"].map((id) => ({ kind: TEST_KIND.name, parts: [id] }));
    const removed = await removeWithRecord(store, keys, TEST_REMOVAL_KIND, { id: "x" });
    expect(removed.kind).toBe("success");
    expect(store.list(TEST_KIND)).toEqual([]);
    expect(store.get(TEST_REMOVAL_KIND, ["x"]).found).toBe(true);
    await store.close();

    for (const failAtWrite of [1, 2, 3]) {
      const trialDirectory = await tempDirectory();
      try {
        const seeded = await open(trialDirectory);
        for (const [index, id] of ["a", "b", "c"].entries()) {
          const written = await seeded.put(TEST_KIND, { id, text: "old", count: index });
          expect(written.kind).toBe("success");
        }
        await seeded.close();

        const failing = await open(trialDirectory, { failAtWrite });
        const trialKeys = ["a", "b", "c"].map((id) => ({
          kind: TEST_KIND.name,
          parts: [id],
        }));
        const failed = await removeWithRecord(failing, trialKeys, TEST_REMOVAL_KIND, {
          id: "x",
        });
        expect(failed.kind).toBe("failure");
        if (failed.kind !== "failure") {
          throw new Error("the removal did not fail");
        }
        expect(failed.reason).toBe("not_writable");
        await failing.close();

        const reopened = await open(trialDirectory);
        expect(
          reopened
            .list(TEST_KIND)
            .map((record) => record.value.id)
            .sort(),
        ).toEqual(["a", "b", "c"]);
        expect(reopened.get(TEST_REMOVAL_KIND, ["x"]).found).toBe(false);
        await reopened.close();
      } finally {
        await rm(trialDirectory, { recursive: true, force: true });
      }
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-10: the removal record and the old records never exist together", async () => {
  for (const killAtWrite of [1, 2, 3, 4, 0]) {
    const stateDirectory = await tempDirectory();
    try {
      const child = Bun.spawn(
        [process.execPath, CHILD_SCRIPT, stateDirectory, "remove", String(killAtWrite)],
        { stdout: "pipe", stderr: "ignore" },
      );
      const [stdout, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        child.exited,
      ]);
      if (killAtWrite === 0) {
        expect(exitCode).toBe(0);
        expect(stdout).toContain("removed");
      }

      const store = await open(stateDirectory);
      const oldIds = store
        .list(TEST_KIND)
        .map((record) => record.value.id)
        .sort();
      const removal = store.get(TEST_REMOVAL_KIND, ["x"]).found;
      if (killAtWrite === 0) {
        expect(oldIds).toEqual([]);
        expect(removal).toBe(true);
      } else {
        expect(oldIds).toEqual(["a", "b", "c"]);
        expect(removal).toBe(false);
      }
      await store.close();
    } finally {
      await rm(stateDirectory, { recursive: true, force: true });
    }
  }
}, 30000);
