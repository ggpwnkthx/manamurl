import { failure, type Outcome } from "../../shared/outcome";
import {
  type DevicePermissionRecord,
  devicePermissionKind,
  type ForwardRecord,
  forwardKind,
  type PreviewRecord,
  previewKind,
} from "../../shared/records/connections";
import { type CredentialCopyRecord, credentialCopyKind } from "../../shared/records/credentials";
import {
  type ReviewNoteRecord,
  reviewNoteKind,
  type SeenMarkRecord,
  seenMarkKind,
  type TestRunRecord,
  testRunKind,
} from "../../shared/records/kept";
import {
  type AgentMessageRecord,
  agentMessageKind,
  type PublicationRequestRecord,
  publicationRequestKind,
  type QuestionRecord,
  type QueueEntryRecord,
  type QueueStatusRecord,
  questionKind,
  queueEntryKind,
  queueStatusKind,
} from "../../shared/records/messages";
import { workspaceKind } from "../../shared/records/projects";
import type { RecordKey, RecordKind } from "../../shared/records/record-kind";
import { type RemovalRecord, removalKind } from "../../shared/records/runs";
import { type GivenSkillRecord, givenSkillKind } from "../../shared/records/skills";
import { removeWithRecord } from "../store/changes";
import type { Committed, Store, StoreRefusal } from "../store/store";

// An addition to the specification: queueStatus, seenMark and credentialCopy
// tell nothing after their workspace is gone, so a removal deletes them too.
const WORKSPACE_REMOVED_KINDS: readonly RecordKind<unknown>[] = [
  queueEntryKind,
  agentMessageKind,
  questionKind,
  publicationRequestKind,
  reviewNoteKind,
  testRunKind,
  forwardKind,
  previewKind,
  givenSkillKind,
  devicePermissionKind,
  queueStatusKind,
  seenMarkKind,
  credentialCopyKind,
];

function removedRecordBelongsToWorkspace(
  kind: RecordKind<unknown>,
  value: unknown,
  workspaceId: string,
): boolean {
  if (kind.name === queueEntryKind.name) {
    return (value as QueueEntryRecord).workspaceId === workspaceId;
  }
  if (kind.name === queueStatusKind.name) {
    return (value as QueueStatusRecord).workspaceId === workspaceId;
  }
  if (kind.name === agentMessageKind.name) {
    return (value as AgentMessageRecord).receiverId === workspaceId;
  }
  if (kind.name === questionKind.name) {
    const question = value as QuestionRecord;
    return question.senderId === workspaceId && question.answer === undefined;
  }
  if (kind.name === publicationRequestKind.name) {
    const request = value as PublicationRequestRecord;
    return request.workspaceId === workspaceId && request.decision === undefined;
  }
  if (kind.name === reviewNoteKind.name) {
    return (value as ReviewNoteRecord).workspaceId === workspaceId;
  }
  if (kind.name === testRunKind.name) {
    return (value as TestRunRecord).workspaceId === workspaceId;
  }
  if (kind.name === forwardKind.name) {
    return (value as ForwardRecord).workspaceId === workspaceId;
  }
  if (kind.name === previewKind.name) {
    return (value as PreviewRecord).workspaceId === workspaceId;
  }
  if (kind.name === givenSkillKind.name) {
    return (value as GivenSkillRecord).workspaceId === workspaceId;
  }
  if (kind.name === devicePermissionKind.name) {
    const permission = value as DevicePermissionRecord;
    return permission.scope === "workspace" && permission.scopeId === workspaceId;
  }
  if (kind.name === seenMarkKind.name) {
    return (value as SeenMarkRecord).workspaceId === workspaceId;
  }
  if (kind.name === credentialCopyKind.name) {
    return (value as CredentialCopyRecord).workspaceId === workspaceId;
  }
  return false;
}

export function workspaceRecordKeys(store: Pick<Store, "list">, workspaceId: string): RecordKey[] {
  const keys: RecordKey[] = [{ kind: workspaceKind.name, parts: [workspaceId] }];
  for (const kind of WORKSPACE_REMOVED_KINDS) {
    for (const stored of store.list(kind)) {
      if (removedRecordBelongsToWorkspace(kind, stored.value, workspaceId)) {
        keys.push({ kind: kind.name, parts: stored.parts });
      }
    }
  }
  return keys;
}

export async function removeWorkspaceRecords(
  store: Store,
  removal: RemovalRecord,
): Promise<Outcome<Committed, StoreRefusal | "absent">> {
  const workspace = store.get(workspaceKind, [removal.id]);
  if (!workspace.found) {
    return failure("absent", `there is no workspace ${removal.id}`);
  }
  const keys = workspaceRecordKeys(store, removal.id);
  return removeWithRecord(store, keys, removalKind, removal);
}
