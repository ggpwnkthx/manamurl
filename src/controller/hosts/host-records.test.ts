import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import { ensureLocalHost, LOCAL_HOST_ID, openHostRecords } from "./host-records";

async function openTestStore(directory: string): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock: new TestClock(1_000),
  });
  if (opened.kind !== "success") {
    throw new Error(`store did not open: ${opened.kind}`);
  }
  return opened.value;
}

async function makeDirectory(): Promise<string> {
  return mkdtemp(join(tmpdir(), "manamurl-host-records-"));
}

test("HST-1: an empty store gets the local host", async () => {
  const directory = await makeDirectory();
  try {
    const store = await openTestStore(directory);
    try {
      const first = await ensureLocalHost(store);
      expect(first.kind).toBe("success");
      const records = openHostRecords(store, new SequenceIdSource());
      expect(records.list()).toEqual([
        {
          id: LOCAL_HOST_ID,
          name: "This machine",
          logins: true,
          maxWorkspaces: 20,
        },
      ]);
      const second = await ensureLocalHost(store);
      expect(second.kind).toBe("success");
      expect(records.list()).toHaveLength(1);
    } finally {
      await store.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("HST-1: the local host cannot be removed", async () => {
  const directory = await makeDirectory();
  try {
    const store = await openTestStore(directory);
    try {
      await ensureLocalHost(store);
      const records = openHostRecords(store, new SequenceIdSource());
      const removed = await records.remove(LOCAL_HOST_ID);
      expect(removed.kind).toBe("failure");
      if (removed.kind === "failure") {
        expect(removed.reason).toBe("local_host");
      }
    } finally {
      await store.close();
    }
    const reopened = await openTestStore(directory);
    try {
      const records = openHostRecords(reopened, new SequenceIdSource());
      const local = records.get(LOCAL_HOST_ID);
      expect(local).toEqual({
        found: true,
        item: {
          id: LOCAL_HOST_ID,
          name: "This machine",
          logins: true,
          maxWorkspaces: 20,
        },
      });
    } finally {
      await reopened.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("HST-1: a new name of the local host stays", async () => {
  const directory = await makeDirectory();
  try {
    const store = await openTestStore(directory);
    try {
      await ensureLocalHost(store);
      const records = openHostRecords(store, new SequenceIdSource());
      const updated = await records.update(LOCAL_HOST_ID, (old) => ({ ...old, name: "desk" }));
      expect(updated.kind).toBe("success");
      const ensured = await ensureLocalHost(store);
      expect(ensured.kind).toBe("success");
      if (ensured.kind === "success") {
        expect(ensured.value.name).toBe("desk");
      }
      expect(records.get(LOCAL_HOST_ID)).toEqual({
        found: true,
        item: {
          id: LOCAL_HOST_ID,
          name: "desk",
          logins: true,
          maxWorkspaces: 20,
        },
      });
    } finally {
      await store.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
