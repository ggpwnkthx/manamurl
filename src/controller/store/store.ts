import { chmod, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { Found, Outcome } from "../../shared/outcome";
import { ABSENT, failure, found, success, unknown } from "../../shared/outcome";
import type { RecordKey, RecordKind } from "../../shared/records/record-kind";
import type { StoreFaults } from "./faults";
import { type BadRecord, splitRows } from "./load-records";
import type { FromWorker, StoreWrite, ToWorker } from "./messages";
import { MIGRATIONS, type Migration } from "./migrations";

export const CONTROLLER_SCHEMA_VERSION = 1; // STO-12
export const WRITE_BLOCK_LIMIT_MS = 10; // STO-28
export const WRITE_TIME_LIMIT_MS = 5000; // STO-29

export type StoreRefusal = "invalid" | "not_writable" | "write_timeout" | "bad_record";

export type OpenRefusal = "not_writable" | "locked" | "migration_failed" | "newer_schema";

export type StoreOptions = {
  stateDirectory: string;
  kinds: readonly RecordKind<unknown>[];
  clock: Clock;
  faults?: StoreFaults;
  migrations?: readonly Migration[];
};

export type StoredRecord<T> = {
  readonly parts: readonly string[];
  readonly value: T;
  readonly revision: number;
};

export interface Transaction {
  get<T>(kind: RecordKind<T>, parts: readonly string[]): Found<T>;
  list<T>(kind: RecordKind<T>): readonly StoredRecord<T>[];
  put<T>(kind: RecordKind<T>, value: T): void;
  delete(key: RecordKey): void;
}

export type Committed = {
  revision: number;
  changes: readonly {
    kind: string;
    parts: readonly string[];
    revision: number;
    deleted: boolean;
  }[];
};

export interface Store {
  readonly migration?: { from: number; to: number };
  get<T>(kind: RecordKind<T>, parts: readonly string[]): Found<T>;
  list<T>(kind: RecordKind<T>): readonly StoredRecord<T>[];
  put<T>(kind: RecordKind<T>, value: T): Promise<Outcome<number, StoreRefusal>>;
  transact<R extends string>(
    change: (tx: Transaction) => Outcome<true, R>,
    options?: { requested: boolean },
  ): Promise<Outcome<Committed, StoreRefusal | R>>;
  onWriteFailure(listener: (failure: { message: string; requested: boolean }) => void): () => void;
  badRecords(): readonly BadRecord[];
  deleteBadRecord(kind: string, key: string): Promise<Outcome<Committed, StoreRefusal | "absent">>;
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

async function readOwnerMessage(ownerPath: string): Promise<string> {
  try {
    const text = await readFile(ownerPath, "utf8");
    const parsed: unknown = JSON.parse(text);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "pid" in parsed &&
      typeof parsed.pid === "number"
    ) {
      return `The store is in use by process ${parsed.pid}.`;
    }
    return "The store is in use by a process that is not known.";
  } catch {
    return "The store is in use by a process that is not known.";
  }
}

function schemaVersionFor(migrations: readonly Migration[]): number {
  let highest: number | undefined;
  for (const migration of migrations) {
    if (highest === undefined || migration.to > highest) {
      highest = migration.to;
    }
  }
  return highest ?? CONTROLLER_SCHEMA_VERSION;
}

async function pruneStoreCopies(stateDirectory: string): Promise<void> {
  const names = await readdir(stateDirectory);
  const copies: { name: string; time: number }[] = [];
  for (const name of names) {
    const match = /^store-copy-(-?\d+)-v\d+\.db$/.exec(name);
    if (match === null) {
      continue;
    }
    const timeText = match[1];
    if (timeText === undefined) {
      continue;
    }
    copies.push({ name, time: Number(timeText) });
  }
  copies.sort((left, right) => {
    if (left.time !== right.time) {
      return right.time - left.time;
    }
    return left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
  });
  for (const old of copies.slice(3)) {
    await unlink(join(stateDirectory, old.name));
  }
}

export async function openStore(options: StoreOptions): Promise<Outcome<Store, OpenRefusal>> {
  // a compiled program finds the worker by its path below --root
  const worker = new Worker(
    import.meta.url.includes("$bunfs")
      ? "./controller/store/writer-worker.ts"
      : new URL("./writer-worker.ts", import.meta.url).href,
  );
  const databasePath = join(options.stateDirectory, "store.db");
  const ownerPath = join(options.stateDirectory, "store.owner");
  const faults = options.faults;
  const clock = options.clock;
  const migrations = options.migrations ?? MIGRATIONS;
  const version = schemaVersionFor(migrations);

  const first = await new Promise<FromWorker>((resolve) => {
    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      resolve(event.data);
    };
    const message: ToWorker = {
      type: "open",
      path: databasePath,
      version,
      migrations,
      time: clock.now(),
      ...(faults === undefined ? {} : { faults }),
    };
    worker.postMessage(message);
  });

  if (first.type === "open_refused") {
    await worker.terminate();
    if (first.reason === "locked") {
      return failure("locked", await readOwnerMessage(ownerPath));
    }
    return failure(first.reason, first.message);
  }
  if (first.type !== "opened") {
    await worker.terminate();
    throw new Bug(`unexpected answer from the writer thread: ${first.type}`);
  }

  await writeFile(ownerPath, JSON.stringify({ pid: process.pid }), { mode: 0o600 });
  await chmod(ownerPath, 0o600);

  const migration = first.migration;
  if (migration !== undefined) {
    await pruneStoreCopies(options.stateDirectory);
  }

  const split = splitRows(first.rows, options.kinds);
  const badRecordsList: BadRecord[] = split.bad;
  const records = new Map<string, Map<string, MemoryRecord>>();
  for (const [kindName, storedRecords] of split.good) {
    const kindRecords = new Map<string, MemoryRecord>();
    records.set(kindName, kindRecords);
    for (const record of storedRecords) {
      kindRecords.set(JSON.stringify(record.parts), {
        parts: record.parts,
        value: record.value,
        revision: record.revision,
      });
    }
  }

  let currentRevision = first.revision;
  let nextCommitId = 1;
  let closed = false;
  const listeners = new Set<(failure: { message: string; requested: boolean }) => void>();
  const pendingCommits = new Map<number, (message: FromWorker) => void>();
  let resolveClosed: ((message: FromWorker) => void) | null = null;
  let tail: Promise<void> = Promise.resolve();

  worker.onmessage = (event: MessageEvent<FromWorker>) => {
    const message = event.data;
    switch (message.type) {
      case "committed":
      case "cancelled":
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

  function sendCommit(
    id: number,
    writes: StoreWrite[],
    currentFaults: StoreFaults | undefined,
    flag: SharedArrayBuffer,
  ): Promise<FromWorker> {
    return new Promise<FromWorker>((resolve) => {
      pendingCommits.set(id, resolve);
      const message: ToWorker = {
        type: "commit",
        id,
        writes,
        flag,
        ...(currentFaults === undefined ? {} : { faults: currentFaults }),
      };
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

  function reportWriteFailure(message: string, requested: boolean): void {
    for (const listener of [...listeners]) {
      listener({ message, requested });
    }
  }

  function hasBadRecord(kind: string, key: string): boolean {
    return badRecordsList.some((record) => record.kind === kind && record.key === key);
  }

  async function runTransact<R extends string>(
    change: (tx: Transaction) => Outcome<true, R>,
    requested: boolean,
    answer: (result: Outcome<Committed, StoreRefusal | R>) => void,
    forcedDelete?: { kind: string; key: string },
  ): Promise<void> {
    const writes: StoreWrite[] = [];
    const overlay = new Map<string, Map<string, MemoryRecord | null>>();
    let nextRevision = currentRevision;
    let invalidMessage: string | null = null;
    let badRecordMessage: string | null = null;

    function effectiveRecord(kindName: string, key: string): MemoryRecord | undefined {
      const kindOverlay = overlay.get(kindName);
      if (kindOverlay?.has(key)) {
        const pending = kindOverlay.get(key);
        return pending === null ? undefined : pending;
      }
      return records.get(kindName)?.get(key);
    }

    function txGet<T>(kind: RecordKind<T>, parts: readonly string[]): Found<T> {
      const key = JSON.stringify(parts);
      const record = effectiveRecord(kind.name, key);
      if (record === undefined) {
        return ABSENT;
      }
      return found(record.value as T);
    }

    function txList<T>(kind: RecordKind<T>): readonly StoredRecord<T>[] {
      const combined = new Map<string, MemoryRecord>();
      const committed = records.get(kind.name);
      if (committed !== undefined) {
        for (const [key, record] of committed) {
          combined.set(key, record);
        }
      }
      const kindOverlay = overlay.get(kind.name);
      if (kindOverlay !== undefined) {
        for (const [key, record] of kindOverlay) {
          if (record === null) {
            combined.delete(key);
          } else {
            combined.set(key, record);
          }
        }
      }
      return [...combined.entries()]
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([, record]) => ({
          parts: record.parts,
          value: record.value as T,
          revision: record.revision,
        }));
    }

    function txPut<T>(kind: RecordKind<T>, value: T): void {
      const parts = kind.key(value);
      const key = JSON.stringify(parts);
      if (hasBadRecord(kind.name, key)) {
        if (badRecordMessage === null) {
          badRecordMessage = `the record ${kind.name} ${key} is not readable`;
        }
        return;
      }
      const checked = kind.schema.safeParse(value);
      if (!checked.success) {
        if (invalidMessage === null) {
          invalidMessage = `${kind.name} ${parts.join(" ")}: ${firstFaultText(checked.error.issues)}`;
        }
        return;
      }
      const content = JSON.stringify(value);
      if (content === undefined) {
        if (invalidMessage === null) {
          invalidMessage = `${kind.name} ${parts.join(" ")}: (root): value cannot be written as JSON`;
        }
        return;
      }
      nextRevision += 1;
      const revision = nextRevision;
      writes.push({ kind: kind.name, key, value: content, revision });
      const kindOverlay = overlay.get(kind.name) ?? new Map<string, MemoryRecord | null>();
      overlay.set(kind.name, kindOverlay);
      kindOverlay.set(key, { parts, value, revision });
    }

    function txDelete(key: RecordKey): void {
      const keyText = JSON.stringify(key.parts);
      if (hasBadRecord(key.kind, keyText)) {
        if (badRecordMessage === null) {
          badRecordMessage = `the record ${key.kind} ${keyText} is not readable`;
        }
        return;
      }
      const existing = effectiveRecord(key.kind, keyText);
      if (existing === undefined) {
        return;
      }
      nextRevision += 1;
      const revision = nextRevision;
      writes.push({ kind: key.kind, key: keyText, value: null, revision });
      const kindOverlay = overlay.get(key.kind) ?? new Map<string, MemoryRecord | null>();
      overlay.set(key.kind, kindOverlay);
      kindOverlay.set(keyText, null);
    }

    const transaction: Transaction = {
      get: txGet,
      list: txList,
      put: txPut,
      delete: txDelete,
    };
    const result = change(transaction);
    if (result.kind === "unknown") {
      throw new Bug(`a store change gave an unknown result: ${result.cause}`);
    }
    if (result.kind === "failure") {
      answer(failure(result.reason, result.message, result.externalText));
      return;
    }
    if (badRecordMessage !== null) {
      answer(failure("bad_record", badRecordMessage));
      return;
    }
    if (invalidMessage !== null) {
      answer(failure("invalid", invalidMessage));
      return;
    }
    if (forcedDelete !== undefined) {
      nextRevision += 1;
      writes.push({
        kind: forcedDelete.kind,
        key: forcedDelete.key,
        value: null,
        revision: nextRevision,
      });
    }
    if (writes.length === 0) {
      answer(success({ revision: currentRevision, changes: [] }));
      return;
    }

    const id = nextCommitId;
    nextCommitId += 1;
    const flagBuffer = new SharedArrayBuffer(4);
    const flag = new Int32Array(flagBuffer);
    let answered = false;
    const give = (outcome: Outcome<Committed, StoreRefusal | R>): void => {
      if (answered) {
        return;
      }
      answered = true;
      answer(outcome);
    };

    const replyPromise = sendCommit(id, writes, faults, flagBuffer);
    const cancelTimer = clock.after(WRITE_TIME_LIMIT_MS, () => {
      const oldFlag = Atomics.compareExchange(flag, 0, 0, 1);
      if (oldFlag === 0) {
        give(failure("write_timeout", "the write took more than 5 seconds"));
      } else if (oldFlag === 2) {
        give(unknown("timeout", "the write took more than 5 seconds"));
      }
    });
    const reply = await replyPromise;
    cancelTimer();

    if (reply.type === "cancelled") {
      give(failure("write_timeout", "the write took more than 5 seconds"));
      return;
    }
    if (reply.type === "refused") {
      reportWriteFailure(reply.message, requested);
      give(failure("not_writable", reply.message));
      return;
    }
    if (reply.type !== "committed" || reply.id !== id) {
      const message = "unexpected answer from the writer thread";
      reportWriteFailure(message, requested);
      give(failure("not_writable", message));
      return;
    }

    for (const write of writes) {
      const kindRecords = records.get(write.kind) ?? new Map<string, MemoryRecord>();
      records.set(write.kind, kindRecords);
      if (write.value === null) {
        kindRecords.delete(write.key);
      } else {
        kindRecords.set(write.key, {
          parts: parseRowKey(write.key),
          value: JSON.parse(write.value) as unknown,
          revision: write.revision,
        });
      }
    }
    for (const write of writes) {
      if (write.revision > currentRevision) {
        currentRevision = write.revision;
      }
    }
    give(
      success({
        revision: currentRevision,
        changes: writes.map((write) => ({
          kind: write.kind,
          parts: parseRowKey(write.key),
          revision: write.revision,
          deleted: write.value === null,
        })),
      }),
    );
  }

  function transactInternal<R extends string>(
    change: (tx: Transaction) => Outcome<true, R>,
    options?: { requested: boolean },
    forcedDelete?: { kind: string; key: string },
  ): Promise<Outcome<Committed, StoreRefusal | R>> {
    if (closed) {
      return Promise.resolve(failure("not_writable", "the store is closed"));
    }
    const requested = options?.requested ?? true;
    return new Promise<Outcome<Committed, StoreRefusal | R>>((resolve, reject) => {
      const run = tail.then(() => runTransact(change, requested, resolve, forcedDelete));
      tail = run.then(
        () => undefined,
        () => undefined,
      );
      run.then(
        () => undefined,
        (error: unknown) => {
          reject(error);
        },
      );
    });
  }

  function transact<R extends string>(
    change: (tx: Transaction) => Outcome<true, R>,
    options?: { requested: boolean },
  ): Promise<Outcome<Committed, StoreRefusal | R>> {
    return transactInternal(change, options);
  }

  function onWriteFailure(
    listener: (failure: { message: string; requested: boolean }) => void,
  ): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  function badRecords(): readonly BadRecord[] {
    return [...badRecordsList];
  }

  async function deleteBadRecord(
    kind: string,
    key: string,
  ): Promise<Outcome<Committed, StoreRefusal | "absent">> {
    const result = await transactInternal(
      () =>
        hasBadRecord(kind, key)
          ? success(true)
          : failure("absent", `There is no bad record ${kind} ${key}.`),
      { requested: true },
      { kind, key },
    );
    if (result.kind === "success") {
      const index = badRecordsList.findIndex(
        (record) => record.kind === kind && record.key === key,
      );
      if (index >= 0) {
        badRecordsList.splice(index, 1);
      }
    }
    return result;
  }

  async function put<T>(kind: RecordKind<T>, value: T): Promise<Outcome<number, StoreRefusal>> {
    const result = await transact((tx) => {
      tx.put(kind, value);
      return success(true);
    });
    if (result.kind === "failure") {
      return failure(result.reason, result.message, result.externalText);
    }
    if (result.kind === "unknown") {
      return unknown(result.cause, result.message, result.externalText);
    }
    const changed = result.value.changes[0];
    if (changed === undefined) {
      throw new Bug("put did not write a record");
    }
    return success(changed.revision);
  }

  async function close(): Promise<void> {
    if (closed) {
      return;
    }
    closed = true;
    const closedMessage = await new Promise<FromWorker>((resolve) => {
      resolveClosed = resolve;
      const message: ToWorker = { type: "close" };
      worker.postMessage(message);
    });
    if (closedMessage.type !== "closed") {
      throw new Bug(`unexpected answer from the writer thread: ${closedMessage.type}`);
    }
    await worker.terminate();
  }

  const store: Store = {
    get,
    list,
    put,
    transact,
    onWriteFailure,
    badRecords,
    deleteBadRecord,
    close,
    ...(migration === undefined ? {} : { migration }),
  };
  return success(store);
}
