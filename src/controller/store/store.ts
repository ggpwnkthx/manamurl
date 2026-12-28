import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { Found, Outcome } from "../../shared/outcome";
import { ABSENT, failure, found, success } from "../../shared/outcome";
import type { RecordKind } from "../../shared/records/record-kind";
import type { FromWorker, StoreWrite, ToWorker } from "./messages";

export const CONTROLLER_SCHEMA_VERSION = 1; // STO-12

export type StoreRefusal = "invalid" | "not_writable" | "write_timeout" | "bad_record";

export type OpenRefusal = "not_writable" | "locked" | "migration_failed" | "newer_schema";

export type StoreOptions = {
  stateDirectory: string;
  kinds: readonly RecordKind<unknown>[];
  clock: Clock;
};

export type StoredRecord<T> = {
  readonly parts: readonly string[];
  readonly value: T;
  readonly revision: number;
};

export interface Store {
  get<T>(kind: RecordKind<T>, parts: readonly string[]): Found<T>;
  list<T>(kind: RecordKind<T>): readonly StoredRecord<T>[];
  put<T>(kind: RecordKind<T>, value: T): Promise<Outcome<number, StoreRefusal>>;
  close(): Promise<void>;
}

type MemoryRecord = {
  readonly parts: readonly string[];
  readonly value: unknown;
  readonly revision: number;
};

function parseRowKey(key: string): readonly string[] {
  const parsed: unknown = JSON.parse(key);
  if (!Array.isArray(parsed) || !parsed.every((part) => typeof part === "string")) {
    throw new Bug(`store key is not a list of strings: ${key}`);
  }
  return parsed;
}

function firstFaultText(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): string {
  const issue = issues[0];
  if (issue === undefined) {
    return "invalid value";
  }
  const path = issue.path.map(String).join(".");
  return `${path === "" ? "(root)" : path}: ${issue.message}`;
}

export async function openStore(options: StoreOptions): Promise<Outcome<Store, OpenRefusal>> {
  // a compiled program finds the worker by its path below --root
  const worker = new Worker(
    import.meta.url.includes("$bunfs")
      ? "./controller/store/writer-worker.ts"
      : new URL("./writer-worker.ts", import.meta.url).href,
  );
  const databasePath = join(options.stateDirectory, "store.db");

  const first = await new Promise<FromWorker>((resolve) => {
    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      resolve(event.data);
    };
    const message: ToWorker = {
      type: "open",
      path: databasePath,
      version: CONTROLLER_SCHEMA_VERSION,
    };
    worker.postMessage(message);
  });

  if (first.type === "open_refused") {
    await worker.terminate();
    return failure(first.reason, first.message);
  }
  if (first.type !== "opened") {
    await worker.terminate();
    throw new Bug(`unexpected answer from the writer thread: ${first.type}`);
  }

  const records = new Map<string, Map<string, MemoryRecord>>();
  let highestRevision = 0;
  for (const row of first.rows) {
    const kindRecords = records.get(row.kind) ?? new Map<string, MemoryRecord>();
    records.set(row.kind, kindRecords);
    kindRecords.set(row.key, {
      parts: parseRowKey(row.key),
      value: JSON.parse(row.value) as unknown,
      revision: row.revision,
    });
    if (row.revision > highestRevision) {
      highestRevision = row.revision;
    }
  }

  let nextCommitId = 1;
  let closed = false;
  const pendingCommits = new Map<number, (message: FromWorker) => void>();
  let resolveClosed: ((message: FromWorker) => void) | null = null;

  worker.onmessage = (event: MessageEvent<FromWorker>) => {
    const message = event.data;
    switch (message.type) {
      case "committed":
      case "refused": {
        const resolve = pendingCommits.get(message.id);
        pendingCommits.delete(message.id);
        resolve?.(message);
        break;
      }
      case "closed":
        resolveClosed?.(message);
        resolveClosed = null;
        break;
      case "opened":
      case "open_refused":
        break;
      default:
        assertNever(message);
    }
  };

  function sendCommit(id: number, writes: StoreWrite[]): Promise<FromWorker> {
    return new Promise<FromWorker>((resolve) => {
      pendingCommits.set(id, resolve);
      const message: ToWorker = { type: "commit", id, writes };
      worker.postMessage(message);
    });
  }

  function get<T>(kind: RecordKind<T>, parts: readonly string[]): Found<T> {
    const key = JSON.stringify(parts);
    const record = records.get(kind.name)?.get(key);
    if (record === undefined) {
      return ABSENT;
    }
    return found(record.value as T);
  }

  function list<T>(kind: RecordKind<T>): readonly StoredRecord<T>[] {
    const kindRecords = records.get(kind.name);
    if (kindRecords === undefined) {
      return [];
    }
    return [...kindRecords.entries()]
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([, record]) => ({
        parts: record.parts,
        value: record.value as T,
        revision: record.revision,
      }));
  }

  async function put<T>(kind: RecordKind<T>, value: T): Promise<Outcome<number, StoreRefusal>> {
    const checked = kind.schema.safeParse(value);
    if (!checked.success) {
      return failure("invalid", firstFaultText(checked.error.issues));
    }

    const parts = kind.key(value);
    const key = JSON.stringify(parts);
    const content = JSON.stringify(value);
    if (content === undefined) {
      return failure("invalid", "(root): value cannot be written as JSON");
    }

    const revision = highestRevision + 1;
    const id = nextCommitId;
    nextCommitId += 1;
    const reply = await sendCommit(id, [{ kind: kind.name, key, value: content, revision }]);

    if (reply.type === "refused") {
      return failure("not_writable", reply.message);
    }
    if (reply.type !== "committed" || reply.id !== id) {
      return failure("not_writable", "unexpected answer from the writer thread");
    }

    const kindRecords = records.get(kind.name) ?? new Map<string, MemoryRecord>();
    records.set(kind.name, kindRecords);
    kindRecords.set(key, { parts, value, revision });
    if (revision > highestRevision) {
      highestRevision = revision;
    }
    return success(revision);
  }

  async function close(): Promise<void> {
    if (closed) {
      return;
    }
    const closedMessage = await new Promise<FromWorker>((resolve) => {
      resolveClosed = resolve;
      const message: ToWorker = { type: "close" };
      worker.postMessage(message);
    });
    if (closedMessage.type !== "closed") {
      throw new Bug(`unexpected answer from the writer thread: ${closedMessage.type}`);
    }
    closed = true;
    await worker.terminate();
  }

  return success({ get, list, put, close });
}
