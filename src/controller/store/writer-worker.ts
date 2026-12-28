import { Database } from "bun:sqlite";
import { assertNever } from "../../shared/bug";
import type { StoreFaults } from "./faults";
import type { FromWorker, StoreRow, StoreWrite, ToWorker } from "./messages";

declare var self: Worker;

let database: Database | null = null;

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

function openDatabase(path: string, version: number): FromWorker {
  let opened: Database | null = null;
  try {
    opened = new Database(path);
    opened.exec("PRAGMA busy_timeout = 0;");
    opened.exec("PRAGMA locking_mode = EXCLUSIVE;");
    opened.exec("BEGIN EXCLUSIVE;");
    opened.exec("COMMIT;");
    opened.exec("PRAGMA journal_mode = WAL;");
    opened.exec("PRAGMA synchronous = FULL;");

    const existingTables = opened
      .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('meta', 'records')")
      .all();
    const isNew = existingTables.length === 0;

    opened.exec(
      "CREATE TABLE IF NOT EXISTS meta(name TEXT PRIMARY KEY, value TEXT); CREATE TABLE IF NOT EXISTS records(kind TEXT, key TEXT, value TEXT, revision INTEGER, PRIMARY KEY(kind, key));",
    );
    if (isNew) {
      opened
        .query("INSERT INTO meta(name, value) VALUES ('schema_version', ?)")
        .run(String(version));
    }

    const revisionRow = opened.query("SELECT value FROM meta WHERE name = 'revision'").get() as {
      value: string;
    } | null;
    let revision: number;
    if (revisionRow === null) {
      const highestRow = opened.query("SELECT MAX(revision) AS highest FROM records").get() as {
        highest: number | null;
      };
      revision = highestRow.highest ?? 0;
      opened.query("INSERT INTO meta(name, value) VALUES ('revision', ?)").run(String(revision));
    } else {
      revision = Number(revisionRow.value);
    }

    database = opened;
    const rows = opened.query("SELECT kind, key, value, revision FROM records").all() as StoreRow[];
    return { type: "opened", rows, revision };
  } catch (error) {
    if (opened !== null) {
      opened.close();
    }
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
    const pause = new Int32Array(faults.pause);
    Atomics.store(pause, 1, 1);
    while (Atomics.load(pause, 0) === 1) {
      Atomics.wait(pause, 0, 1);
    }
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
  return { type: "closed" };
}

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  switch (message.type) {
    case "open":
      self.postMessage(openDatabase(message.path, message.version));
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
