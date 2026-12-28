import { assertNever } from "../../shared/bug";
import type { Outcome } from "../../shared/outcome";
import { failure, success, unknown } from "../../shared/outcome";
import { type HostRecord, hostKind } from "../../shared/records/hosts";
import { projectKind, type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import type { Store, StoreRefusal } from "../store/store";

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
  record: unknown,
): Promise<Outcome<WorkspaceRecord, StoreRefusal | "host_absent" | "project_absent">> {
  const checked = workspaceKind.schema.safeParse(record);
  if (!checked.success) {
    return failure("invalid", firstFaultText(checked.error.issues));
  }
  const workspaceRecord = checked.data;
  const result = await store.transact<"host_absent" | "project_absent">((tx) => {
    const project = tx.get(projectKind, [workspaceRecord.projectId]);
    if (!project.found) {
      return failure("project_absent", `there is no project ${workspaceRecord.projectId}`);
    }
    const host = tx.get(hostKind, [workspaceRecord.hostId]);
    if (!host.found) {
      return failure("host_absent", `there is no host ${workspaceRecord.hostId}`);
    }
    tx.put(workspaceKind, workspaceRecord);
    return success(true);
  });
  switch (result.kind) {
    case "success":
      return success(workspaceRecord);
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
  record: HostRecord,
): Promise<Outcome<HostRecord, StoreRefusal | "name_in_use">> {
  const result = await store.transact<"name_in_use">((tx) => {
    const lowered = record.name.toLowerCase();
    for (const stored of tx.list(hostKind)) {
      if (stored.value.name.toLowerCase() === lowered) {
        return failure("name_in_use", `the host "${stored.value.name}" has this name`);
      }
    }
    tx.put(hostKind, record);
    return success(true);
  });
  switch (result.kind) {
    case "success":
      return success(record);
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}
