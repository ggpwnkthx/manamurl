import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pauseWriter } from "../../testing/pause-writer";
import { TestClock } from "../../testing/test-clock";
import { TEST_KIND } from "../../testing/test-kind";
import type { StoreFaults } from "./faults";
import type { Migration } from "./migrations";
import { openStore } from "./store";

const COPY_PATTERN = /^store-copy-.+-v\d+\.db$/;

async function withDirectory(run: (stateDirectory: string) => Promise<void>): Promise<void> {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-migration-"));
  try {
    await run(stateDirectory);
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
}

function createVersionOne(stateDirectory: string): void {
  const store = new Database(join(stateDirectory, "store.db"));
  try {
    store.exec(
      "CREATE TABLE meta(name TEXT PRIMARY KEY, value TEXT); CREATE TABLE records(kind TEXT, key TEXT, value TEXT, revision INTEGER, PRIMARY KEY(kind, key));",
    );
    store.query("INSERT INTO meta(name, value) VALUES ('schema_version', '1')").run();
    store.query("INSERT INTO meta(name, value) VALUES ('revision', '1')").run();
    store
      .query("INSERT INTO records(kind, key, value, revision) VALUES (?, ?, ?, ?)")
      .run("test", JSON.stringify(["a"]), JSON.stringify({ id: "a", text: "old", count: 1 }), 1);
  } finally {
    store.close();
  }
}

async function copyNames(stateDirectory: string): Promise<string[]> {
  const names = await readdir(stateDirectory);
  return names.filter((name) => COPY_PATTERN.test(name)).sort();
}

test("STO-13: the open ends only after the migration", async () => {
  await withDirectory(async (stateDirectory) => {
    const clock = new TestClock(1000);
    createVersionOne(stateDirectory);
    const faults: StoreFaults = {};
    const pause = pauseWriter(faults);
    const migrations: readonly Migration[] = [
      {
        to: 2,
        statements: ["UPDATE records SET value = replace(value, 'old', 'new')"],
      },
    ];
    let settled = false;
    const pending = openStore({
      stateDirectory,
      kinds: [TEST_KIND],
      clock,
      faults,
      migrations,
    });
    pending.then(() => {
      settled = true;
    });
    try {
      await pause.waiting();
      await Promise.resolve();
      expect(settled).toBe(false);
      pause.release();
      const outcome = await pending;
      expect(outcome.kind).toBe("success");
      if (outcome.kind !== "success") {
        return;
      }
      const record = outcome.value.get(TEST_KIND, ["a"]);
      expect(record.found).toBe(true);
      if (record.found) {
        expect(record.item.text).toBe("new");
      }
      expect(outcome.value.migration).toEqual({ from: 1, to: 2 });
      await outcome.value.close();
    } finally {
      pause.release();
    }
  });
}, 30000);

test("STO-14: the copy exists before the first conversion", async () => {
  await withDirectory(async (stateDirectory) => {
    const clock = new TestClock(1000);
    createVersionOne(stateDirectory);
    const faults: StoreFaults = {};
    const pause = pauseWriter(faults);
    const migrations: readonly Migration[] = [
      {
        to: 2,
        statements: ["UPDATE records SET value = replace(value, 'old', 'new')"],
      },
    ];
    const pending = openStore({
      stateDirectory,
      kinds: [TEST_KIND],
      clock,
      faults,
      migrations,
    });
    try {
      await pause.waiting();
      const names = await readdir(stateDirectory);
      const copies = names.filter((name) => /^store-copy-.+-v1\.db$/.test(name));
      expect(copies).toHaveLength(1);
      const copyName = copies[0];
      if (copyName === undefined) {
        return;
      }
      const copy = new Database(join(stateDirectory, copyName));
      try {
        const record = copy
          .query("SELECT value FROM records WHERE kind = ? AND key = ?")
          .get("test", JSON.stringify(["a"])) as { value: string } | null;
        expect(record).not.toBeNull();
        if (record !== null) {
          const value: unknown = JSON.parse(record.value);
          expect(value).toMatchObject({ id: "a", text: "old" });
        }
        const version = copy
          .query("SELECT value FROM meta WHERE name = 'schema_version'")
          .get() as { value: string } | null;
        expect(version?.value).toBe("1");
      } finally {
        copy.close();
      }
      pause.release();
      const outcome = await pending;
      expect(outcome.kind).toBe("success");
      if (outcome.kind === "success") {
        await outcome.value.close();
      }
    } finally {
      pause.release();
    }
  });
}, 30000);

test("STO-15: a failed step keeps version and records", async () => {
  for (const failingStep of [0, 1]) {
    await withDirectory(async (stateDirectory) => {
      const clock = new TestClock(1000);
      createVersionOne(stateDirectory);
      const conversion = "UPDATE records SET value = replace(value, 'old', 'new')";
      const failure = "UPDATE nothing SET x = 1";
      const statements = failingStep === 0 ? [failure, conversion] : [conversion, failure];
      const outcome = await openStore({
        stateDirectory,
        kinds: [TEST_KIND],
        clock,
        migrations: [{ to: 2, statements }],
      });
      expect(outcome.kind).toBe("failure");
      if (outcome.kind === "failure") {
        expect(outcome.reason).toBe("migration_failed");
      }
      const names = await readdir(stateDirectory);
      const copyName = names.find((name) => /^store-copy-.+-v1\.db$/.test(name));
      expect(copyName).toBeDefined();
      if (copyName === undefined) {
        return;
      }
      const copy = new Database(join(stateDirectory, copyName));
      const store = new Database(join(stateDirectory, "store.db"));
      try {
        const metaStore = store.query("SELECT name, value FROM meta ORDER BY name").all();
        const metaCopy = copy.query("SELECT name, value FROM meta ORDER BY name").all();
        expect(metaStore).toEqual(metaCopy);
        const recordsStore = store
          .query("SELECT kind, key, value, revision FROM records ORDER BY kind, key")
          .all();
        const recordsCopy = copy
          .query("SELECT kind, key, value, revision FROM records ORDER BY kind, key")
          .all();
        expect(recordsStore).toEqual(recordsCopy);
      } finally {
        copy.close();
        store.close();
      }
    });
  }
}, 30000);

test("STO-16: a failed migration names cause and copy", async () => {
  await withDirectory(async (stateDirectory) => {
    const clock = new TestClock(1000);
    createVersionOne(stateDirectory);
    const outcome = await openStore({
      stateDirectory,
      kinds: [TEST_KIND],
      clock,
      migrations: [{ to: 2, statements: ['UPDATE "nothing" SET x = 1'] }],
    });
    expect(outcome.kind).toBe("failure");
    if (outcome.kind !== "failure") {
      return;
    }
    expect(outcome.reason).toBe("migration_failed");
    const names = await readdir(stateDirectory);
    const copyName = names.find((name) => /^store-copy-.+-v1\.db$/.test(name));
    expect(copyName).toBeDefined();
    if (copyName === undefined) {
      return;
    }
    const copyPath = join(stateDirectory, copyName);
    expect(outcome.message).toContain("no such table: nothing");
    expect(outcome.message).toContain(copyPath);
    expect(existsSync(copyPath)).toBe(true);
  });
}, 30000);

test("STO-55: three copies stay, and a failure deletes none", async () => {
  await withDirectory(async (stateDirectory) => {
    const clock = new TestClock(1000);
    createVersionOne(stateDirectory);
    for (const to of [2, 3, 4, 5, 6]) {
      clock.advance(1000);
      const outcome = await openStore({
        stateDirectory,
        kinds: [TEST_KIND],
        clock,
        migrations: [{ to, statements: ["UPDATE records SET revision = revision"] }],
      });
      expect(outcome.kind).toBe("success");
      if (outcome.kind !== "success") {
        return;
      }
      await outcome.value.close();
    }
    const kept = await copyNames(stateDirectory);
    expect(kept).toEqual([
      "store-copy-4000-v3.db",
      "store-copy-5000-v4.db",
      "store-copy-6000-v5.db",
    ]);
    clock.advance(1000);
    const failed = await openStore({
      stateDirectory,
      kinds: [TEST_KIND],
      clock,
      migrations: [{ to: 7, statements: ["UPDATE nothing SET x = 1"] }],
    });
    expect(failed.kind).toBe("failure");
    const afterFailure = await copyNames(stateDirectory);
    expect(afterFailure).toEqual([
      "store-copy-4000-v3.db",
      "store-copy-5000-v4.db",
      "store-copy-6000-v5.db",
      "store-copy-7000-v6.db",
    ]);
  });
}, 30000);
