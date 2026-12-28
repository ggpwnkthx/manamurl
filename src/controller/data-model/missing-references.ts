import type { RecordKind } from "../../shared/records/record-kind";
import { removalKind } from "../../shared/records/runs";
import type { BadRecord } from "../store/load-records";
import type { Store } from "../store/store";

export function findMissingReferences(
  store: Store,
  kinds: readonly RecordKind<unknown>[],
): readonly BadRecord[] {
  const kindsByName = new Map<string, RecordKind<unknown>>();
  for (const kind of kinds) {
    kindsByName.set(kind.name, kind);
  }
  const badRecords = store.badRecords();
  const missing: BadRecord[] = [];

  for (const kind of kinds) {
    for (const record of store.list(kind)) {
      for (const ref of kind.refs(record.value)) {
        const keyText = JSON.stringify(ref.parts);
        const referenceParts = ref.parts.join(" ");
        const isBad = badRecords.some(
          (badRecord) => badRecord.kind === ref.kind && badRecord.key === keyText,
        );
        if (isBad) {
          missing.push({
            kind: kind.name,
            parts: record.parts,
            key: JSON.stringify(record.parts),
            cause: `refers to bad ${ref.kind} ${referenceParts}`,
          });
          continue;
        }
        const targetKind = kindsByName.get(ref.kind);
        if (targetKind !== undefined && store.get(targetKind, ref.parts).found) {
          continue;
        }
        if (ref.kind === "workspace" && store.get(removalKind, ref.parts).found) {
          continue;
        }
        missing.push({
          kind: kind.name,
          parts: record.parts,
          key: JSON.stringify(record.parts),
          cause: `refers to absent ${ref.kind} ${referenceParts}`,
        });
      }
    }
  }

  return missing;
}
