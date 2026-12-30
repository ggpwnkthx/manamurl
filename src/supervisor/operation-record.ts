import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Clock } from "../shared/clock";
import { failure, type Outcome, success } from "../shared/outcome";

// Addition to the specification: the operation record keeps an ended operation for 7 days.
export const OPERATION_KEEP_MS = 604800000;

export type Ended = { ok: true; result: unknown } | { ok: false; message: string };

export type Seen = { seen: "new" } | { seen: "ended"; ended: Ended } | { seen: "open" };

export type OperationRecord = {
  begin(
    id: string,
    method: string,
    params: unknown,
  ): Outcome<Seen, "different_data" | "bad_identifier" | "not_saved">;
  end(id: string, ended: Ended): Outcome<true, "not_saved">;
  close(): void;
};

const OPERATION_ID = /^[0-9a-f]{32}$/;
const BAD_IDENTIFIER_MESSAGE = "The operation identifier is not correct.";
const OLD_IDENTIFIER_MESSAGE = "The operation identifier is too old.";
const DIFFERENT_DATA_MESSAGE = "The operation identifier has different data.";
const NOT_SAVED_MESSAGE = "The operation record could not be saved.";
const NOT_READABLE_MESSAGE = "The operation record could not be read.";

interface Row {
  readonly data_hash: string;
  readonly ended: string | null;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function withoutOperationField(value: unknown): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return value;
  }
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key !== "op") {
      result[key] = item;
    }
  }
  return result;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
    .join(",")}}`;
}

function dataHash(method: string, params: unknown): string {
  const text = canonicalJson({ method, params: withoutOperationField(params) });
  return createHash("sha256").update(text).digest("hex");
}

function operationTime(id: string): number {
  return Number.parseInt(id.slice(0, 12), 16);
}

export function openOperationRecord(
  path: string,
  clock: Clock,
): Outcome<OperationRecord, "not_readable"> {
  const directory = dirname(path);
  let db: Database | undefined;
  try {
    if (!existsSync(directory)) {
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      chmodSync(directory, 0o700);
    }
    const fileExisted = existsSync(path);
    db = new Database(path);
    if (!fileExisted) {
      chmodSync(path, 0o600);
    }
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA synchronous = FULL");
    db.exec(`
      CREATE TABLE IF NOT EXISTS operations (
        id TEXT PRIMARY KEY,
        method TEXT NOT NULL,
        data_hash TEXT NOT NULL,
        ended TEXT,
        started_at INTEGER NOT NULL,
        ended_at INTEGER
      )
    `);
    const cutoff = clock.now() - OPERATION_KEEP_MS;
    try {
      db.run("DELETE FROM operations WHERE ended_at IS NOT NULL AND ended_at < ?", [cutoff]);
    } catch (error) {
      // A write that the disk refuses is reported by begin and end (card step 5).
      void error;
    }
    const writeEnd = db.transaction((id: string, endedJson: string, endedAt: number) => {
      db?.run("UPDATE operations SET ended = ?, ended_at = ? WHERE id = ?", [
        endedJson,
        endedAt,
        id,
      ]);
    });
    const record: OperationRecord = {
      begin(id, method, params): Outcome<Seen, "different_data" | "bad_identifier" | "not_saved"> {
        if (!OPERATION_ID.test(id)) {
          return failure("bad_identifier", BAD_IDENTIFIER_MESSAGE);
        }
        if (clock.now() - operationTime(id) > OPERATION_KEEP_MS) {
          return failure("bad_identifier", OLD_IDENTIFIER_MESSAGE);
        }
        const hash = dataHash(method, params);
        try {
          const row = db?.query("SELECT data_hash, ended FROM operations WHERE id = ?").get(id) as
            | Row
            | null
            | undefined;
          if (row !== null && row !== undefined) {
            if (row.data_hash !== hash) {
              return failure("different_data", DIFFERENT_DATA_MESSAGE);
            }
            if (row.ended === null) {
              return success({ seen: "open" });
            }
            return success({ seen: "ended", ended: JSON.parse(row.ended) as Ended });
          }
          db?.run(
            "INSERT INTO operations (id, method, data_hash, ended, started_at, ended_at) VALUES (?, ?, ?, NULL, ?, NULL)",
            [id, method, hash, clock.now()],
          );
          return success({ seen: "new" });
        } catch (error) {
          return failure("not_saved", NOT_SAVED_MESSAGE, errorText(error));
        }
      },
      end(id, ended): Outcome<true, "not_saved"> {
        try {
          writeEnd(id, JSON.stringify(ended), clock.now());
          return success(true);
        } catch (error) {
          return failure("not_saved", NOT_SAVED_MESSAGE, errorText(error));
        }
      },
      close(): void {
        db?.close();
      },
    };
    return success(record);
  } catch (error) {
    if (db !== undefined) {
      try {
        db.close();
      } catch (closeError) {
        void closeError;
      }
    }
    return failure("not_readable", NOT_READABLE_MESSAGE, errorText(error));
  }
}
