import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { TEST_KIND, TEST_REMOVAL_KIND } from "../../testing/test-kind";
import { CONTROLLER_SCHEMA_VERSION, openStore, type Store } from "./store";

async function openTestStore(stateDirectory: string): Promise<Store> {
  const result = await openStore({
    stateDirectory,
    kinds: [TEST_KIND, TEST_REMOVAL_KIND],
    clock: systemClock,
  });
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

test("STO-12: a new store contains the controller schema version", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-store-"));
  try {
    const store = await openTestStore(stateDirectory);
    await store.close();

    const database = new Database(join(stateDirectory, "store.db"));
    try {
      const row = database.query("SELECT value FROM meta WHERE name = 'schema_version'").get() as {
        value: string;
      } | null;
      expect(row?.value).toBe(String(CONTROLLER_SCHEMA_VERSION));
      expect(row?.value).toBe("1");
    } finally {
      database.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-1: a record is shown only after the commit", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-store-"));
  try {
    const store = await openTestStore(stateDirectory);
    try {
      const value = { id: "a", text: "x", count: 1 };
      const pending = store.put(TEST_KIND, value);

      expect(store.get(TEST_KIND, ["a"]).found).toBe(false);

      const result = await pending;
      expect(result.kind).toBe("success");
      expect(store.get(TEST_KIND, ["a"])).toEqual({ found: true, item: value });
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-1: a confirmed record is there after a new open", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-store-"));
  try {
    const value = { id: "a", text: "x", count: 1 };
    let revision = -1;

    const first = await openTestStore(stateDirectory);
    try {
      const result = await first.put(TEST_KIND, value);
      expect(result.kind).toBe("success");
      if (result.kind !== "success") {
        return;
      }
      revision = result.value;
    } finally {
      await first.close();
    }

    const second = await openTestStore(stateDirectory);
    try {
      expect(second.list(TEST_KIND)).toEqual([{ parts: ["a"], value, revision }]);
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("STO-1: a value that fails the schema is not saved", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-store-"));
  try {
    const badValue: { id: string; text: string; count: number } = JSON.parse(
      '{"id":"a","text":"x","count":"x"}',
    );

    const first = await openTestStore(stateDirectory);
    try {
      const result = await first.put(TEST_KIND, badValue);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("invalid");
      }
      expect(first.get(TEST_KIND, ["a"]).found).toBe(false);
    } finally {
      await first.close();
    }

    const second = await openTestStore(stateDirectory);
    try {
      expect(second.get(TEST_KIND, ["a"]).found).toBe(false);
      expect(second.list(TEST_KIND)).toEqual([]);
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
