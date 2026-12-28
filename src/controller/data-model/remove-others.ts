import { failure, type Outcome, success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { devicePermissionKind } from "../../shared/records/connections";
import { secretKind } from "../../shared/records/credentials";
import { harnessOnHostKind, hostCleanupKind, hostKind } from "../../shared/records/hosts";
import { projectKind, type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import type { RecordKey, RecordKind } from "../../shared/records/record-kind";
import { type RemovalRecord, removalKind } from "../../shared/records/runs";
import { skillDecisionKind } from "../../shared/records/skills";
import { attemptKind, goalKind, taskEventKind, taskKind } from "../../shared/records/tasks";
import { type ScheduleRecord, scheduleKind, scheduleRunKind } from "../../shared/records/texts";
import type { Committed, Store, StoreRefusal, Transaction } from "../store/store";
import { workspaceRecordKeys } from "./remove";

function deleteWhere<T>(
  tx: Transaction,
  kind: RecordKind<T>,
  matches: (value: T) => boolean,
): void {
  for (const stored of tx.list(kind)) {
    if (matches(stored.value)) {
      tx.delete({ kind: kind.name, parts: stored.parts });
    }
  }
}

function deleteHostAndRelatedRecords(tx: Transaction, hostId: string): void {
  tx.delete({ kind: hostKind.name, parts: [hostId] });
  deleteWhere(tx, harnessOnHostKind, (value) => value.hostId === hostId);
  deleteWhere(tx, hostCleanupKind, (value) => value.hostId === hostId);
}

function absentRecordMessage(key: RecordKey): string {
  return `there is no ${key.kind} ${key.parts.join(" ")}`;
}

export async function removeProjectRecords(
  store: Store,
  projectId: string,
): Promise<Outcome<Committed, StoreRefusal | "absent" | "in_use">> {
  return store.transact<"absent" | "in_use">((tx) => {
    const project = tx.get(projectKind, [projectId]);
    if (!project.found) {
      return failure("absent", `there is no project ${projectId}`);
    }
    const workspaces = tx
      .list(workspaceKind)
      .filter((stored) => stored.value.projectId === projectId);
    if (workspaces.length > 0) {
      return failure("in_use", `the project has ${workspaces.length} workspaces`);
    }
    tx.delete({ kind: projectKind.name, parts: [projectId] });
    deleteWhere(tx, goalKind, (value) => value.projectId === projectId);
    deleteWhere(tx, taskKind, (value) => value.projectId === projectId);
    deleteWhere(tx, attemptKind, (value) => value.projectId === projectId);
    deleteWhere(tx, taskEventKind, (value) => value.projectId === projectId);
    deleteWhere(tx, scheduleKind, (value) => value.projectId === projectId);
    deleteWhere(tx, scheduleRunKind, (value) => value.projectId === projectId);
    deleteWhere(tx, secretKind, (value) => value.range === projectId);
    deleteWhere(tx, skillDecisionKind, (value) => value.projectId === projectId);
    deleteWhere(
      tx,
      devicePermissionKind,
      (value) => value.scope === "project" && value.scopeId === projectId,
    );
    return success(true);
  });
}

export async function removeHostRecords(
  store: Store,
  hostId: string,
): Promise<Outcome<Committed, StoreRefusal | "absent" | "in_use">> {
  return store.transact<"absent" | "in_use">((tx) => {
    const host = tx.get(hostKind, [hostId]);
    if (!host.found) {
      return failure("absent", `there is no host ${hostId}`);
    }
    const workspaces = tx.list(workspaceKind).filter((stored) => stored.value.hostId === hostId);
    if (workspaces.length > 0) {
      return failure("in_use", `the host has ${workspaces.length} workspaces`);
    }
    deleteHostAndRelatedRecords(tx, hostId);
    return success(true);
  });
}

export async function removeLostHostRecords(
  store: Store,
  hostId: string,
  removalFor: (workspace: WorkspaceRecord) => RemovalRecord,
): Promise<Outcome<Committed, StoreRefusal | "absent">> {
  return store.transact<"absent">((tx) => {
    const host = tx.get(hostKind, [hostId]);
    if (!host.found) {
      return failure("absent", `there is no host ${hostId}`);
    }
    const workspaces = tx
      .list(workspaceKind)
      .filter((stored) => stored.value.hostId === hostId)
      .map((stored) => stored.value);
    for (const workspace of workspaces) {
      for (const key of workspaceRecordKeys(tx, workspace.id)) {
        tx.delete(key);
      }
      tx.put(removalKind, removalFor(workspace));
    }
    deleteHostAndRelatedRecords(tx, hostId);
    return success(true);
  });
}

export async function removeOneRecord(
  store: Store,
  key: RecordKey,
): Promise<Outcome<Committed, StoreRefusal | "absent">> {
  const kind = ALL_RECORD_KINDS.find((candidate) => candidate.name === key.kind);
  if (kind === undefined) {
    return failure("absent", absentRecordMessage(key));
  }
  return store.transact<"absent">((tx) => {
    const existing = tx.get(kind, key.parts);
    if (!existing.found) {
      return failure("absent", absentRecordMessage(key));
    }
    if (key.kind === scheduleKind.name) {
      const schedule = existing.item as ScheduleRecord;
      for (const stored of tx.list(scheduleRunKind)) {
        if (
          stored.value.projectId === schedule.projectId &&
          stored.value.scheduleId === schedule.id
        ) {
          tx.delete({ kind: scheduleRunKind.name, parts: stored.parts });
        }
      }
    }
    tx.delete(key);
    return success(true);
  });
}

export async function deleteRemovalRecord(
  store: Store,
  id: string,
  options: { work: boolean; lossConfirmed: boolean },
  deleteSavedWork: (saved: string) => Promise<Outcome<true>>,
): Promise<Outcome<Committed>> {
  const current = store.get(removalKind, [id]);
  if (!current.found) {
    return failure("absent", `there is no removal ${id}`);
  }
  if (options.work && !options.lossConfirmed) {
    return failure("loss_not_confirmed", "the deletion of saved work needs a loss confirmation");
  }
  if (options.work && current.item.saved !== undefined) {
    const deleted = await deleteSavedWork(current.item.saved);
    if (deleted.kind !== "success") {
      return deleted;
    }
  }
  return store.transact((tx) => {
    tx.delete({ kind: removalKind.name, parts: [id] });
    for (const kind of ALL_RECORD_KINDS) {
      for (const stored of tx.list(kind)) {
        const refersToWorkspace = kind
          .refs(stored.value)
          .some(
            (ref) =>
              ref.kind === workspaceKind.name && ref.parts.length === 1 && ref.parts[0] === id,
          );
        if (refersToWorkspace) {
          tx.delete({ kind: kind.name, parts: stored.parts });
        }
      }
    }
    return success(true);
  });
}
