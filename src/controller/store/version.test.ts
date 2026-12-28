import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { TEST_KIND } from "../../testing/test-kind";
import { openStore } from "./store";

async function withDirectory(run: (stateDirectory: string) => Promise<void>): Promise<void> {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-version-"));
  try {
    await run(stateDirectory);
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
}

function createVersionNinetyNine(stateDirectory: string): void {
  const store = new Database(join(stateDirectory, "store.db"));
  try {
    store.exec(
      "CREATE TABLE meta(name TEXT PRIMARY KEY, value TEXT); CREATE TABLE records(kind TEXT, key TEXT, value TEXT, revision INTEGER, PRIMARY KEY(kind, key));",
    );
    store.query("INSERT INTO meta(name, value) VALUES ('schema_version', '99')").run();
  } finally {
    store.close();
  }
}

test("STO-17: a newer store is not written", async () => {
  await withDirectory(async (stateDirectory) => {
    createVersionNinetyNine(stateDirectory);
    const path = join(stateDirectory, "store.db");
    const before = await readFile(path);
    const outcome = await openStore({
      stateDirectory,
      kinds: [TEST_KIND],
      clock: systemClock,
    });
    expect(outcome.kind).toBe("failure");
    if (outcome.kind === "failure") {
      expect(outcome.reason).toBe("newer_schema");
    }
    const after = await readFile(path);
    expect(after.equals(before)).toBe(true);
  });
});

test("STO-18: the refusal shows the two versions", async () => {
  await withDirectory(async (stateDirectory) => {
    createVersionNinetyNine(stateDirectory);
    const outcome = await openStore({
      stateDirectory,
      kinds: [TEST_KIND],
      clock: systemClock,
    });
    expect(outcome).toEqual({
      kind: "failure",
      reason: "newer_schema",
      message: "The store has the schema version 99. This controller supports the version 1.",
    });
  });
});

test("STO-19: a store without a version keeps all records", async () => {
  await withDirectory(async (stateDirectory) => {
    const values = [
      { id: "a", text: "first", count: 1 },
      { id: "b", text: "second", count: 2 },
      { id: "c", text: "third", count: 3 },
    ];
    const database = new Database(join(stateDirectory, "store.db"));
    try {
      database.exec(
        "CREATE TABLE records(kind TEXT, key TEXT, value TEXT, revision INTEGER, PRIMARY KEY(kind, key));",
      );
      const insert = database.query(
        "INSERT INTO records(kind, key, value, revision) VALUES (?, ?, ?, ?)",
      );
      for (let index = 0; index < values.length; index++) {
        const value = values[index];
        if (value === undefined) {
          continue;
        }
        insert.run(TEST_KIND.name, JSON.stringify([value.id]), JSON.stringify(value), index + 1);
      }
    } finally {
      database.close();
    }

    const outcome = await openStore({
      stateDirectory,
      kinds: [TEST_KIND],
      clock: systemClock,
    });
    expect(outcome.kind).toBe("success");
    if (outcome.kind !== "success") {
      return;
    }
    expect(outcome.value.list(TEST_KIND)).toEqual(
      values.map((value, index) => ({
        parts: [value.id],
        value,
        revision: index + 1,
      })),
    );
    await outcome.value.close();

    const check = new Database(join(stateDirectory, "store.db"));
    try {
      const row = check.query("SELECT value FROM meta WHERE name = 'schema_version'").get() as {
        value: string;
      } | null;
      expect(row?.value).toBe("1");
    } finally {
      check.close();
    }

    const names = await readdir(stateDirectory);
    const copies = names.filter((name) => /^store-copy-.+-v0\.db$/.test(name));
    expect(copies).toHaveLength(1);
  });
});
