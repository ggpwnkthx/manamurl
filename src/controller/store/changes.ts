import { failure, type Outcome, success } from "../../shared/outcome";
import type { RecordKey, RecordKind } from "../../shared/records/record-kind";
import type { Committed, Store, StoreRefusal } from "./store";

function sameParts(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((part, index) => part === right[index]);
}

export async function moveToPosition<T extends { position: number }>(
  store: Store,
  kind: RecordKind<T>,
  group: (value: T) => boolean,
  parts: readonly string[],
  index: number,
): Promise<Outcome<Committed, StoreRefusal | "absent">> {
  return store.transact((tx) => {
    const target = tx.get(kind, parts);
    if (!target.found || !group(target.item)) {
      return failure("absent", "there is no such entry");
    }
    const ordered = tx
      .list(kind)
      .map((record) => record.value)
      .filter(group)
      .sort((left, right) => left.position - right.position);
    const currentIndex = ordered.findIndex((value) => sameParts(kind.key(value), parts));
    const moved = ordered[currentIndex];
    if (currentIndex < 0 || moved === undefined) {
      return failure("absent", "there is no such entry");
    }
    ordered.splice(currentIndex, 1);
    const destination = Math.max(0, Math.min(index, ordered.length));
    ordered.splice(destination, 0, moved);
    for (const [position, value] of ordered.entries()) {
      if (value.position !== position) {
        tx.put(kind, { ...value, position });
      }
    }
    return success(true);
  });
}

export async function removeWithRecord<R>(
  store: Store,
  keys: readonly RecordKey[],
  removalKind: RecordKind<R>,
  removal: R,
): Promise<Outcome<Committed, StoreRefusal>> {
  return store.transact((tx) => {
    for (const key of keys) {
      tx.delete(key);
    }
    tx.put(removalKind, removal);
    return success(true);
  });
}
