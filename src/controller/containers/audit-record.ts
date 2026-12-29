import { assertNever } from "../../shared/bug";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../../shared/outcome";
import { type AuditResultRecord, auditResultKind } from "../../shared/records/runs";
import type { Store } from "../store/store";
import type { AuditResult } from "./audit";

export type StoredAudit = {
  time: number;
  passed: boolean;
  checks: Record<string, "ok" | "fail" | "not_known">;
};

export function auditRecorder(
  store: Store,
  workspaceId: string,
): (result: AuditResult) => Promise<Outcome<true, string>> {
  return async (result: AuditResult): Promise<Outcome<true, string>> => {
    const checks = result.containers.flatMap((container) =>
      container.checks.map((check) => ({
        name: `${container.name}/${check.id}`,
        result: check.state,
      })),
    );
    const outcome = await store.transact((tx) => {
      for (const stored of tx.list(auditResultKind)) {
        if (stored.value.workspaceId === workspaceId) {
          tx.delete({ kind: auditResultKind.name, parts: stored.parts });
        }
      }
      tx.put(auditResultKind, { workspaceId, at: result.time, checks });
      return success(true);
    });
    switch (outcome.kind) {
      case "success":
        return success(true);
      case "failure":
        return failure(outcome.reason, outcome.message);
      case "unknown":
        return outcome;
      default:
        return assertNever(outcome);
    }
  };
}

export function readLastAudit(store: Store, workspaceId: string): Found<StoredAudit> {
  let newestAt: number | undefined;
  let newestChecks: readonly AuditResultRecord["checks"][number][] = [];
  for (const stored of store.list(auditResultKind)) {
    const record = stored.value;
    if (record.workspaceId !== workspaceId) {
      continue;
    }
    if (newestAt === undefined || record.at > newestAt) {
      newestAt = record.at;
      newestChecks = record.checks;
    }
  }
  if (newestAt === undefined) {
    return ABSENT;
  }
  const checks: Record<string, "ok" | "fail" | "not_known"> = {};
  for (const check of newestChecks) {
    checks[check.name] = check.result;
  }
  const passed = newestChecks.length > 0 && newestChecks.every((check) => check.result === "ok");
  return found({ time: newestAt, passed, checks });
}
