import type { RecordKind } from "../../shared/records/record-kind";
import type { StoredRecord } from "./store";

export type BadRecord = {
  kind: string;
  parts: readonly string[] | null;
  key: string;
  cause: string;
};

type Row = {
  kind: string;
  key: string;
  value: string;
  revision: number;
};

function parseParts(text: string): readonly string[] | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed) && parsed.every((part) => typeof part === "string")) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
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

function sameParts(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  return left.every((part, index) => part === right[index]);
}

export function splitRows(
  rows: readonly Row[],
  kinds: readonly RecordKind<unknown>[],
): { good: Map<string, StoredRecord<unknown>[]>; bad: BadRecord[] } {
  const kindsByName = new Map<string, RecordKind<unknown>>();
  for (const kind of kinds) {
    kindsByName.set(kind.name, kind);
  }
  const good = new Map<string, StoredRecord<unknown>[]>();
  const bad: BadRecord[] = [];

  for (const row of rows) {
    const parts = parseParts(row.key);
    const kind = kindsByName.get(row.kind);
    if (kind === undefined) {
      bad.push({ kind: row.kind, parts, key: row.key, cause: "the kind is not known" });
      continue;
    }
    if (parts === null) {
      bad.push({ kind: row.kind, parts: null, key: row.key, cause: "the key is not readable" });
      continue;
    }
    let parsedValue: unknown;
    try {
      parsedValue = JSON.parse(row.value);
    } catch {
      bad.push({ kind: row.kind, parts, key: row.key, cause: "the value is not JSON" });
      continue;
    }
    const checked = kind.schema.safeParse(parsedValue);
    if (!checked.success) {
      bad.push({
        kind: row.kind,
        parts,
        key: row.key,
        cause: firstFaultText(checked.error.issues),
      });
      continue;
    }
    const value = checked.data;
    if (!sameParts(kind.key(value), parts)) {
      bad.push({
        kind: row.kind,
        parts,
        key: row.key,
        cause: "the key does not agree with the value",
      });
      continue;
    }
    const records = good.get(row.kind) ?? [];
    records.push({ parts, value, revision: row.revision });
    good.set(row.kind, records);
  }

  return { good, bad };
}
