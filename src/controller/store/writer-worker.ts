import { Database } from "bun:sqlite";
import { assertNever } from "../../shared/bug";
import type { FromWorker, StoreRow, StoreWrite, ToWorker } from "./messages";

declare var self: Worker;

let database: Database | null = null;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function openDatabase(path: string, version: number): FromWorker {
  let opened: Database | null = null;
  try {
    opened = new Database(path);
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

    database = opened;
    const rows = opened.query("SELECT kind, key, value, revision FROM records").all() as StoreRow[];
    return { type: "opened", rows };
  } catch (error) {
    if (opened !== null) {
      opened.close();
    }
    return { type: "open_refused", reason: "not_writable", message: errorText(error) };
  }
}

function commitWrites(id: number, writes: StoreWrite[]): FromWorker {
  if (database === null) {
    return { type: "refused", id, message: "store is not open" };
  }
  try {
    const remove = database.query("DELETE FROM records WHERE kind = ? AND key = ?");
    const save = database.query(
      "INSERT INTO records(kind, key, value, revision) VALUES (?, ?, ?, ?) ON CONFLICT(kind, key) DO UPDATE SET value = excluded.value, revision = excluded.revision",
    );
    const run = database.transaction((batch: StoreWrite[]) => {
      for (const write of batch) {
        if (write.value === null) {
          remove.run(write.kind, write.key);
        } else {
          save.run(write.kind, write.key, write.value, write.revision);
        }
      }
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
      self.postMessage(commitWrites(message.id, message.writes));
      break;
    case "close":
      self.postMessage(closeDatabase());
      break;
    default:
      assertNever(message);
  }
};
