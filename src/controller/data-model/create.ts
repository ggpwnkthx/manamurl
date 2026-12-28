import { assertNever, Bug } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import type { Outcome } from "../../shared/outcome";
import { failure, success, unknown } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type HostRecord, hostKind } from "../../shared/records/hosts";
import {
  type ProjectRecord,
  projectKind,
  type WorkspaceRecord,
  workspaceKind,
} from "../../shared/records/projects";
import type { Committed, Store, StoreRefusal } from "../store/store";
import { reserveId } from "./reserve";

const PLACEHOLDER_ID = "0000000000";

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

export async function createWorkspaceRecord(
  store: Store,
  ids: IdSource,
  record: unknown,
): Promise<
  Outcome<WorkspaceRecord, StoreRefusal | "host_absent" | "project_absent" | "no_free_identifier">
> {
  if (typeof record === "object" && record !== null && "id" in record) {
    return failure("invalid", "workspace: an identifier must not be given");
  }
  const checked = workspaceKind.schema.safeParse(
    typeof record === "object" && record !== null ? { ...record, id: PLACEHOLDER_ID } : record,
  );
  if (!checked.success) {
    return failure("invalid", firstFaultText(checked.error.issues));
  }
  let created: WorkspaceRecord | null = null;
  const result = await store.transact<"host_absent" | "project_absent" | "no_free_identifier">(
    (tx) => {
      const project = tx.get(projectKind, [checked.data.projectId]);
      if (!project.found) {
        return failure("project_absent", `there is no project ${checked.data.projectId}`);
      }
      const host = tx.get(hostKind, [checked.data.hostId]);
      if (!host.found) {
        return failure("host_absent", `there is no host ${checked.data.hostId}`);
      }
      const reserved = reserveId(tx, ids, workspaceKind, ALL_RECORD_KINDS);
      switch (reserved.kind) {
        case "success":
          break;
        case "failure":
          return failure(reserved.reason, reserved.message);
        case "unknown":
          throw new Bug(`reserveId gave an unknown result: ${reserved.cause}`);
        default:
          return assertNever(reserved);
      }
      const candidate: WorkspaceRecord = { ...checked.data, id: reserved.value };
      tx.put(workspaceKind, candidate);
      created = candidate;
      return success(true);
    },
  );
  switch (result.kind) {
    case "success":
      if (created === null) {
        throw new Bug("the created workspace is missing");
      }
      return success(created);
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

export async function createHostRecord(
  store: Store,
  ids: IdSource,
  record: Omit<HostRecord, "id">,
): Promise<Outcome<HostRecord, StoreRefusal | "name_in_use" | "no_free_identifier">> {
  let created: HostRecord | null = null;
  const result = await store.transact<"name_in_use" | "no_free_identifier">((tx) => {
    const lowered = record.name.toLowerCase();
    for (const stored of tx.list(hostKind)) {
      if (stored.value.name.toLowerCase() === lowered) {
        return failure("name_in_use", `the host "${stored.value.name}" has this name`);
      }
    }
    const reserved = reserveId(tx, ids, hostKind, ALL_RECORD_KINDS);
    switch (reserved.kind) {
      case "success":
        break;
      case "failure":
        return failure(reserved.reason, reserved.message);
      case "unknown":
        throw new Bug(`reserveId gave an unknown result: ${reserved.cause}`);
      default:
        return assertNever(reserved);
    }
    const candidate: HostRecord = { ...record, id: reserved.value };
    tx.put(hostKind, candidate);
    created = candidate;
    return success(true);
  });
  switch (result.kind) {
    case "success":
      if (created === null) {
        throw new Bug("the created host is missing");
      }
      return success(created);
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

export async function createProjectRecord(
  store: Store,
  ids: IdSource,
  record: Omit<ProjectRecord, "id">,
): Promise<Outcome<ProjectRecord, StoreRefusal | "no_free_identifier">> {
  let created: ProjectRecord | null = null;
  const result = await store.transact<"no_free_identifier">((tx) => {
    const reserved = reserveId(tx, ids, projectKind, ALL_RECORD_KINDS);
    switch (reserved.kind) {
      case "success":
        break;
      case "failure":
        return failure(reserved.reason, reserved.message);
      case "unknown":
        throw new Bug(`reserveId gave an unknown result: ${reserved.cause}`);
      default:
        return assertNever(reserved);
    }
    const candidate: ProjectRecord = { ...record, id: reserved.value };
    tx.put(projectKind, candidate);
    created = candidate;
    return success(true);
  });
  switch (result.kind) {
    case "success":
      if (created === null) {
        throw new Bug("the created project is missing");
      }
      return success(created);
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

export function renameWorkspace(
  store: Store,
  id: string,
  name: string,
): Promise<Outcome<Committed, StoreRefusal | "absent">> {
  return store.transact<"absent">((tx) => {
    const existing = tx.get(workspaceKind, [id]);
    if (!existing.found) {
      return failure("absent", `there is no workspace ${id}`);
    }
    tx.put(workspaceKind, { ...existing.item, name });
    return success(true);
  });
}

export function renameHost(
  store: Store,
  id: string,
  name: string,
): Promise<Outcome<Committed, StoreRefusal | "absent" | "name_in_use">> {
  return store.transact<"absent" | "name_in_use">((tx) => {
    const existing = tx.get(hostKind, [id]);
    if (!existing.found) {
      return failure("absent", `there is no host ${id}`);
    }
    const lowered = name.toLowerCase();
    for (const stored of tx.list(hostKind)) {
      if (stored.value.id === id) {
        continue;
      }
      if (stored.value.name.toLowerCase() === lowered) {
        return failure("name_in_use", `the host "${stored.value.name}" has this name`);
      }
    }
    tx.put(hostKind, { ...existing.item, name });
    return success(true);
  });
}
