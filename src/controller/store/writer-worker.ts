import { Database } from "bun:sqlite";
import { chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { assertNever } from "../../shared/bug";
import type { StoreFaults } from "./faults";
import type { FromWorker, StoreRow, StoreWrite, ToWorker } from "./messages";

declare var self: Worker;

let database: Database | null = null;
let lockDatabase: Database | null = null;

function releaseLock(): void {
  if (lockDatabase !== null) {
    lockDatabase.close();
    lockDatabase = null;
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isBusy(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  if ("code" in error && error.code === "SQLITE_BUSY") {
    return true;
  }
  if ("errno" in error && error.errno === 5) {
    return true;
  }
  return false;
}

function waitPause(pauseBuffer: SharedArrayBuffer): void {
  const pause = new Int32Array(pauseBuffer);
  Atomics.store(pause, 1, 1);
  while (Atomics.load(pause, 0) === 1) {
    Atomics.wait(pause, 0, 1);
  }
}

function openDatabase(message: Extract<ToWorker, { type: "open" }>): FromWorker {
  let opened: Database | null = null;
  try {
    // addition to the specification: the exclusive store lock is a
    // BEGIN IMMEDIATE transaction held open for the life of this worker on a
    // separate store.lock file in the state directory. The operating system
    // releases its lock when the process ends, including after SIGKILL.
    const lockPath = join(dirname(message.path), "store.lock");
    const lockDb = new Database(lockPath);
    lockDatabase = lockDb;
    chmodSync(lockPath, 0o600);
    lockDb.exec("PRAGMA busy_timeout = 0;");
    lockDb.exec("BEGIN IMMEDIATE;");

    const db = new Database(message.path);
    opened = db;
    db.exec("PRAGMA busy_timeout = 0;");
    db.exec("PRAGMA locking_mode = EXCLUSIVE;");
    db.exec("BEGIN EXCLUSIVE;");
    db.exec("COMMIT;");

    const tables = db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
      name: string;
    }[];
    const tableNames = new Set(tables.map((table) => table.name));
    let storedVersion: number | null = null;
    if (tableNames.has("meta")) {
      const versionRow = db.query("SELECT value FROM meta WHERE name = 'schema_version'").get() as {
        value: string;
      } | null;
      if (versionRow !== null) {
        storedVersion = Number(versionRow.value);
      }
    }
    if (storedVersion !== null && storedVersion > message.version) {
      db.close();
      opened = null;
      releaseLock();
      return {
        type: "open_refused",
        reason: "newer_schema",
        message: `The store has the schema version ${storedVersion}. This controller supports the version ${message.version}.`,
      };
    }

    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA synchronous = FULL;");

    const isNew = tableNames.size === 0;
    let oldVersion: number;
    if (isNew) {
      db.exec(
        "CREATE TABLE IF NOT EXISTS meta(name TEXT PRIMARY KEY, value TEXT); CREATE TABLE IF NOT EXISTS records(kind TEXT, key TEXT, value TEXT, revision INTEGER, PRIMARY KEY(kind, key));",
      );
      db.query("INSERT INTO meta(name, value) VALUES ('schema_version', ?)").run(
        String(message.version),
      );
      oldVersion = message.version;
    } else {
      oldVersion = storedVersion ?? 0;
    }
    let migration: { from: number; to: number } | undefined;

    if (oldVersion < message.version) {
      const copyPath = join(dirname(message.path), `store-copy-${message.time}-v${oldVersion}.db`);
      try {
        const escapedCopyPath = copyPath.replaceAll("'", "''");
        db.exec(`VACUUM INTO '${escapedCopyPath}'`);
        chmodSync(copyPath, 0o600);
      } catch (error) {
        db.close();
        opened = null;
        releaseLock();
        return { type: "open_refused", reason: "not_writable", message: errorText(error) };
      }

      const steps = message.migrations
        .filter((candidate) => candidate.to > oldVersion)
        .sort((left, right) => left.to - right.to);
      try {
        let paused = false;
        const runMigration = db.transaction(() => {
          if (oldVersion === 0) {
            db.exec("CREATE TABLE IF NOT EXISTS meta(name TEXT PRIMARY KEY, value TEXT);");
            db.query(
              "INSERT INTO meta(name, value) VALUES ('schema_version', '1') ON CONFLICT(name) DO UPDATE SET value = excluded.value",
            ).run();
          }
          for (const step of steps) {
            for (const statement of step.statements) {
              if (!paused) {
                paused = true;
                if (message.faults?.pause !== undefined) {
                  waitPause(message.faults.pause);
                }
              }
              db.exec(statement);
            }
          }
          db.query(
            "INSERT INTO meta(name, value) VALUES ('schema_version', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value",
          ).run(String(message.version));
        });
        runMigration();
      } catch (error) {
        db.close();
        opened = null;
        releaseLock();
        return {
          type: "open_refused",
          reason: "migration_failed",
          message: `The migration from version ${oldVersion} to ${message.version} failed: ${errorText(error)}. The copy of the store is ${copyPath}.`,
        };
      }
      migration = { from: oldVersion, to: message.version };
    }

    const revisionRow = db.query("SELECT value FROM meta WHERE name = 'revision'").get() as {
      value: string;
    } | null;
    let revision: number;
    if (revisionRow === null) {
      const highestRow = db.query("SELECT MAX(revision) AS highest FROM records").get() as {
        highest: number | null;
      };
      revision = highestRow.highest ?? 0;
      db.query("INSERT INTO meta(name, value) VALUES ('revision', ?)").run(String(revision));
    } else {
      revision = Number(revisionRow.value);
    }

    chmodSync(message.path, 0o600);
    chmodSync(join(dirname(message.path), "store.db-wal"), 0o600);
    database = db;
    const rows = db.query("SELECT kind, key, value, revision FROM records").all() as StoreRow[];
    if (migration !== undefined) {
      return { type: "opened", rows, revision, migration };
    }
    return { type: "opened", rows, revision };
  } catch (error) {
    if (opened !== null) {
      opened.close();
    }
    releaseLock();
    if (isBusy(error)) {
      return { type: "open_refused", reason: "locked", message: "The store is in use." };
    }
    return { type: "open_refused", reason: "not_writable", message: errorText(error) };
  }
}

function commitWrites(
  id: number,
  writes: StoreWrite[],
  faults: StoreFaults | undefined,
  flagBuffer: SharedArrayBuffer,
): FromWorker {
  if (database === null) {
    return { type: "refused", id, message: "store is not open" };
  }
  if (faults?.delayMs !== undefined && faults.delayMs > 0) {
    const delay = new Int32Array(new SharedArrayBuffer(4));
    Atomics.wait(delay, 0, 0, faults.delayMs);
  }
  if (faults?.pause !== undefined) {
    waitPause(faults.pause);
  }
  const flag = new Int32Array(flagBuffer);
  const previousFlag = Atomics.compareExchange(flag, 0, 0, 2);
  if (previousFlag === 1) {
    return { type: "cancelled", id };
  }
  try {
    const remove = database.query("DELETE FROM records WHERE kind = ? AND key = ?");
    const save = database.query(
      "INSERT INTO records(kind, key, value, revision) VALUES (?, ?, ?, ?) ON CONFLICT(kind, key) DO UPDATE SET value = excluded.value, revision = excluded.revision",
    );
    const updateRevision = database.query("UPDATE meta SET value = ? WHERE name = 'revision'");
    const run = database.transaction((batch: StoreWrite[]) => {
      if (faults?.refuseCommit === true) {
        throw new Error("disk refused the write");
      }
      let highest = 0;
      for (let index = 0; index < batch.length; index++) {
        const write = batch[index];
        if (write === undefined) {
          continue;
        }
        const writeNumber = index + 1;
        if (faults?.failAtWrite === writeNumber) {
          throw new Error("test fault");
        }
        if (faults?.killAtWrite === writeNumber) {
          process.kill(process.pid, "SIGKILL");
        }
        if (write.value === null) {
          remove.run(write.kind, write.key);
        } else {
          save.run(write.kind, write.key, write.value, write.revision);
        }
        if (write.revision > highest) {
          highest = write.revision;
        }
      }
      updateRevision.run(String(highest));
    });
    run(writes);
    return { type: "committed", id };
  } catch (error) {
    return { type: "refused", id, message: errorText(error) };
  }
}

function closeDatabase(): FromWorker {
  if (database !== null) {
    database.close();
    database = null;
  }
  releaseLock();
  return { type: "closed" };
}

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  switch (message.type) {
    case "open":
      self.postMessage(openDatabase(message));
      break;
    case "commit":
      self.postMessage(commitWrites(message.id, message.writes, message.faults, message.flag));
      break;
    case "close":
      self.postMessage(closeDatabase());
      break;
    default:
      assertNever(message);
  }
};
