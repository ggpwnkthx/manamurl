import { assertNever, Bug } from "../../shared/bug";
import type { Outcome } from "../../shared/outcome";
import { failure, success, unknown } from "../../shared/outcome";
import { type QueueEntryRecord, queueEntryKind } from "../../shared/records/messages";
import type { Store, StoreRefusal } from "../store/store";

export async function appendQueueEntry(
  store: Store,
  entry: Omit<QueueEntryRecord, "position">,
): Promise<Outcome<QueueEntryRecord, StoreRefusal>> {
  let added: QueueEntryRecord | null = null;
  const result = await store.transact<never>((tx) => {
    let highest = -1;
    for (const stored of tx.list(queueEntryKind)) {
      if (stored.value.workspaceId === entry.workspaceId && stored.value.position > highest) {
        highest = stored.value.position;
      }
    }
    const candidate: QueueEntryRecord = { ...entry, position: highest + 1 };
    tx.put(queueEntryKind, candidate);
    added = candidate;
    return success(true);
  });
  switch (result.kind) {
    case "success":
      if (added === null) {
        throw new Bug("the appended queue entry is missing");
      }
      return success(added);
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}
