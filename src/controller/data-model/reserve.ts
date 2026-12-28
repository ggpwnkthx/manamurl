import type { IdSource } from "../../shared/id-source";
import { failure, type Outcome, success } from "../../shared/outcome";
import { newShortId } from "../../shared/records/identifiers";
import type { RecordKind } from "../../shared/records/record-kind";
import type { Transaction } from "../store/store";

const WORKSPACE_REFERENCE_FIELDS = ["workspaceId", "receiverId", "senderId"] as const;

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isIdentifierUsed(
  tx: Transaction,
  kind: RecordKind<unknown>,
  id: string,
  kinds: readonly RecordKind<unknown>[],
): boolean {
  if (tx.get(kind, [id]).found) {
    return true;
  }
  for (const candidate of kinds) {
    for (const stored of tx.list(candidate)) {
      for (const ref of candidate.refs(stored.value)) {
        if (ref.kind === kind.name && ref.parts.length === 1 && ref.parts[0] === id) {
          return true;
        }
      }
      if (kind.name === "workspace" && isRecordObject(stored.value)) {
        for (const field of WORKSPACE_REFERENCE_FIELDS) {
          if (stored.value[field] === id) {
            return true;
          }
        }
        if (candidate.name === "removal" && stored.value.id === id) {
          return true;
        }
      }
    }
  }
  return false;
}

export function reserveId(
  tx: Transaction,
  ids: IdSource,
  kind: RecordKind<unknown>,
  kinds: readonly RecordKind<unknown>[],
): Outcome<string, "no_free_identifier"> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const id = newShortId(ids);
    if (!isIdentifierUsed(tx, kind, id, kinds)) {
      return success(id);
    }
  }
  return failure("no_free_identifier", "10 random identifiers are in use");
}
