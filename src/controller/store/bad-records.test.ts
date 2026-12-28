import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { systemClock } from "../../shared/clock";
import { success } from "../../shared/outcome";
import { defineKind, type RecordKind } from "../../shared/records/record-kind";
import { TEST_KIND } from "../../testing/test-kind";
import { openStore, type Store } from "./store";

const HARNESS_KIND = defineKind({
  name: "workspace",
  schema: z.strictObject({
    id: z.string(),
    harness: z.string(),
  }),
  key: (value) => [value.id],
});

type SeedRow = {
  kind: string;
  key: string;
  value: string;
  revision: number;
};

async function withDirectory(run: (stateDirectory: string) => Promise<void>): Promise<void> {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-bad-records-"));
  try {
    await run(stateDirectory);
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
}

async function open(stateDirectory: string, kinds: readonly RecordKind<unknown>[] = [TEST_KIND]) {
  const result = await openStore({
    stateDirectory,
    kinds,
    clock: systemClock,
  });
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

async function createStore(
  stateDirectory: string,
  kinds: readonly RecordKind<unknown>[] = [TEST_KIND],
): Promise<void> {
  const store = await open(stateDirectory, kinds);
  await store.close();
}

function addRows(stateDirectory: string, rows: readonly SeedRow[]): void {
  const database = new Database(join(stateDirectory, "store.db"));
  try {
    for (const row of rows) {
      database
        .query("INSERT INTO records(kind, key, value, revision) VALUES (?, ?, ?, ?)")
        .run(row.kind, row.key, row.value, row.revision);
    }
    const highest = rows.reduce((max, row) => Math.max(max, row.revision), 0);
    const meta = database.query("SELECT value FROM meta WHERE name = 'revision'").get() as {
      value: string;
    } | null;
    const current = meta === null ? 0 : Number(meta.value);
    if (highest > current) {
      database.query("UPDATE meta SET value = ? WHERE name = 'revision'").run(String(highest));
    }
  } finally {
    database.close();
  }
}

function readRow(
  stateDirectory: string,
  kind: string,
  key: string,
): { kind: string; key: string; value: string; revision: number } | null {
  const database = new Database(join(stateDirectory, "store.db"));
  try {
    return database
      .query("SELECT kind, key, value, revision FROM records WHERE kind = ? AND key = ?")
      .get(kind, key) as {
      kind: string;
      key: string;
      value: string;
      revision: number;
    } | null;
  } finally {
    database.close();
  }
}

test("STO-20: each kind of damage leaves the good records", async () => {
  await withDirectory(async (stateDirectory) => {
    const first = await open(stateDirectory);
    for (const id of ["a", "b"]) {
      const written = await first.put(TEST_KIND, { id, text: "good", count: 1 });
      expect(written.kind).toBe("success");
    }
    await first.close();

    addRows(stateDirectory, [
      {
        kind: "nope",
        key: JSON.stringify(["x"]),
        value: JSON.stringify({ id: "x" }),
        revision: 3,
      },
      {
        kind: TEST_KIND.name,
        key: JSON.stringify(["broken"]),
        value: '{"id":',
        revision: 4,
      },
      {
        kind: TEST_KIND.name,
        key: JSON.stringify(["c"]),
        value: JSON.stringify({ id: "c", text: "x", count: "3" }),
        revision: 5,
      },
      {
        kind: TEST_KIND.name,
        key: JSON.stringify(["z"]),
        value: JSON.stringify({ id: "y", text: "x", count: 1 }),
        revision: 6,
      },
    ]);

    const store = await open(stateDirectory);
    try {
      expect(
        store
          .list(TEST_KIND)
          .map((record) => record.value.id)
          .sort(),
      ).toEqual(["a", "b"]);
      expect(store.badRecords()).toHaveLength(4);
    } finally {
      await store.close();
    }
  });
});

test("STO-21: a bad record keeps its bytes", async () => {
  await withDirectory(async (stateDirectory) => {
    await createStore(stateDirectory);
    const brokenKey = JSON.stringify(["broken"]);
    addRows(stateDirectory, [
      {
        kind: TEST_KIND.name,
        key: brokenKey,
        value: '{"id":',
        revision: 7,
      },
    ]);
    const before = readRow(stateDirectory, TEST_KIND.name, brokenKey);
    expect(before).not.toBeNull();

    const store = await open(stateDirectory);
    try {
      const written = await store.put(TEST_KIND, { id: "broken", text: "x", count: 1 });
      expect(written.kind).toBe("failure");
      if (written.kind === "failure") {
        expect(written.reason).toBe("bad_record");
      }

      const deleted = await store.transact((tx) => {
        tx.delete({ kind: TEST_KIND.name, parts: ["broken"] });
        return success(true);
      });
      expect(deleted.kind).toBe("failure");
      if (deleted.kind === "failure") {
        expect(deleted.reason).toBe("bad_record");
      }

      const mixed = await store.transact((tx) => {
        tx.put(TEST_KIND, { id: "other", text: "x", count: 1 });
        tx.delete({ kind: TEST_KIND.name, parts: ["broken"] });
        return success(true);
      });
      expect(mixed.kind).toBe("failure");
      if (mixed.kind === "failure") {
        expect(mixed.reason).toBe("bad_record");
      }
      expect(store.get(TEST_KIND, ["other"]).found).toBe(false);
    } finally {
      await store.close();
    }

    expect(readRow(stateDirectory, TEST_KIND.name, brokenKey)).toEqual(before);
  });
});

test("STO-22: each bad record has kind, identifier and cause", async () => {
  await withDirectory(async (stateDirectory) => {
    await createStore(stateDirectory);
    const unknownKey = JSON.stringify(["x"]);
    const brokenKey = JSON.stringify(["broken"]);
    addRows(stateDirectory, [
      {
        kind: "nope",
        key: unknownKey,
        value: JSON.stringify({ id: "x" }),
        revision: 3,
      },
      {
        kind: TEST_KIND.name,
        key: brokenKey,
        value: '{"id":',
        revision: 4,
      },
    ]);

    const store = await open(stateDirectory);
    try {
      const bad = store.badRecords();
      expect(bad).toHaveLength(2);
      expect(bad.find((record) => record.kind === "nope")).toEqual({
        kind: "nope",
        parts: ["x"],
        key: unknownKey,
        cause: "the kind is not known",
      });
      expect(
        bad.find((record) => record.kind === TEST_KIND.name && record.key === brokenKey),
      ).toEqual({
        kind: TEST_KIND.name,
        parts: ["broken"],
        key: brokenKey,
        cause: "the value is not JSON",
      });
    } finally {
      await store.close();
    }
  });
});

test("STO-23: the list of one kind holds all good records", async () => {
  await withDirectory(async (stateDirectory) => {
    const first = await open(stateDirectory);
    for (const id of ["a", "b", "c"]) {
      const written = await first.put(TEST_KIND, { id, text: "good", count: 1 });
      expect(written.kind).toBe("success");
    }
    await first.close();

    addRows(stateDirectory, [
      {
        kind: TEST_KIND.name,
        key: JSON.stringify(["bad"]),
        value: JSON.stringify({ id: "bad", text: "x", count: "3" }),
        revision: 4,
      },
    ]);

    const store = await open(stateDirectory);
    try {
      expect(
        store
          .list(TEST_KIND)
          .map((record) => record.value.id)
          .sort(),
      ).toEqual(["a", "b", "c"]);
      expect(store.badRecords()).toHaveLength(1);
    } finally {
      await store.close();
    }
  });
});

test("STO-24: a record with an unknown harness name is kept", async () => {
  await withDirectory(async (stateDirectory) => {
    const first = await open(stateDirectory, [HARNESS_KIND]);
    const written = await first.put(HARNESS_KIND, { id: "w1", harness: "nope" });
    expect(written.kind).toBe("success");
    await first.close();

    const store = await open(stateDirectory, [HARNESS_KIND]);
    try {
      const records = store.list(HARNESS_KIND);
      expect(records).toHaveLength(1);
      expect(records[0]?.value.harness).toBe("nope");
      expect(store.badRecords()).toEqual([]);
    } finally {
      await store.close();
    }
  });
});

test("STO-42: an error in one record does not stop the store", async () => {
  await withDirectory(async (stateDirectory) => {
    await createStore(stateDirectory);
    addRows(stateDirectory, [
      {
        kind: TEST_KIND.name,
        key: JSON.stringify(["broken"]),
        value: '{"id":',
        revision: 3,
      },
    ]);

    const store: Store = await open(stateDirectory);
    try {
      expect(store.badRecords()).toHaveLength(1);
      const written = await store.put(TEST_KIND, { id: "good", text: "x", count: 1 });
      expect(written.kind).toBe("success");
      expect(store.get(TEST_KIND, ["good"]).found).toBe(true);
    } finally {
      await store.close();
    }
  });
});

test("STO-21: a person can delete a bad record", async () => {
  await withDirectory(async (stateDirectory) => {
    await createStore(stateDirectory);
    const unknownKey = JSON.stringify(["nx"]);
    const brokenKey = JSON.stringify(["broken"]);
    addRows(stateDirectory, [
      {
        kind: "nope",
        key: unknownKey,
        value: JSON.stringify({ id: "nx" }),
        revision: 3,
      },
      {
        kind: TEST_KIND.name,
        key: brokenKey,
        value: '{"id":',
        revision: 4,
      },
    ]);

    const store = await open(stateDirectory);
    try {
      const removed = await store.deleteBadRecord("nope", unknownKey);
      expect(removed.kind).toBe("success");
      expect(store.badRecords().some((record) => record.kind === "nope")).toBe(false);
      expect(store.badRecords()).toHaveLength(1);

      const missing = await store.deleteBadRecord("nope", unknownKey);
      expect(missing.kind).toBe("failure");
      if (missing.kind === "failure") {
        expect(missing.reason).toBe("absent");
      }
      const wrongKind = await store.deleteBadRecord("other", "x");
      expect(wrongKind.kind).toBe("failure");
      if (wrongKind.kind === "failure") {
        expect(wrongKind.reason).toBe("absent");
      }
    } finally {
      await store.close();
    }

    expect(readRow(stateDirectory, "nope", unknownKey)).toBeNull();
    const reopened = await open(stateDirectory);
    try {
      expect(reopened.badRecords().some((record) => record.kind === "nope")).toBe(false);
      expect(reopened.badRecords()).toHaveLength(1);
    } finally {
      await reopened.close();
    }
  });
});
