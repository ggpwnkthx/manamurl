import type { Clock } from "../../shared/clock";
import { ABSENT, type Found, found, type Outcome, success } from "../../shared/outcome";
import { failedStartKind } from "../../shared/records/runs";
import type { Committed, Store, StoreRefusal } from "../store/store";

export const FAILED_START_MAXIMUM = 200; // DGN-40

export async function recordFailedStart(
  store: Store,
  clock: Clock,
  workspaceId: string,
  explanation: string,
): Promise<Outcome<Committed, StoreRefusal>> {
  const now = clock.now();
  return store.transact((tx) => {
    let at = now;
    while (tx.get(failedStartKind, [workspaceId, String(at)]).found) {
      at += 1;
    }
    tx.put(failedStartKind, { workspaceId, at, explanation });
    const ordered = tx
      .list(failedStartKind)
      .map((stored) => stored.value)
      .sort((left, right) => right.at - left.at);
    for (const old of ordered.slice(FAILED_START_MAXIMUM)) {
      tx.delete({ kind: failedStartKind.name, parts: failedStartKind.key(old) });
    }
    return success(true);
  });
}

export function readExplanation(
  store: Store,
  workspaceId: string,
): Found<{ text: string; at: number }> {
  let newest: { text: string; at: number } | undefined;
  for (const stored of store.list(failedStartKind)) {
    const record = stored.value;
    if (record.workspaceId !== workspaceId) {
      continue;
    }
    if (newest === undefined || record.at > newest.at) {
      newest = { text: record.explanation, at: record.at };
    }
  }
  if (newest === undefined) {
    return ABSENT;
  }
  return found(newest);
}
