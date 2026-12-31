import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { KernelStatus } from "../../shared/kernel-status";
import { failure, type Outcome, success } from "../../shared/outcome";
import { type AuditCheck, auditReport, type EngineReport, readAuditReport } from "./audit-report";
import type { ContainerRole } from "./container-spec";
import { checkDeviceMounts } from "./device-mounts";
import type { HostEngine } from "./host-engine";
import { auditKernel, type KernelReportSource } from "./kernel-report";
import { checkProfileIdentity } from "./profile-identity";
import type { Audit, AuditTarget } from "./startup-sequence";

export type AuditResult = {
  time: number;
  passed: boolean;
  containers: { name: string; role: ContainerRole; checks: AuditCheck[] }[];
};

export type AuditDeps = {
  engine: HostEngine;
  kernelReport: KernelReportSource;
  clock: Clock;
  record: (result: AuditResult) => Promise<Outcome<true, string>>;
  requireWorkspace?: false;
};

const KERNEL_REPORT_LIMIT_MS = 10_000; // ISO-42

type KernelResult =
  { kind: "answer"; outcome: Outcome<KernelStatus, string> } | { kind: "timeout" };

function requestKernelReport(
  kernelReport: KernelReportSource,
  name: string,
  clock: Clock,
): Promise<KernelResult> {
  return new Promise((resolve) => {
    let settled = false;
    let cancel = () => {};
    const finish = (result: KernelResult): void => {
      if (settled) {
        return;
      }
      settled = true;
      cancel();
      resolve(result);
    };
    const answer = kernelReport(name);
    cancel = clock.after(KERNEL_REPORT_LIMIT_MS, () => {
      finish({ kind: "timeout" });
    });
    answer.then((outcome) => {
      finish({ kind: "answer", outcome });
    });
  });
}

function missingCheck(
  id: string,
  requirement: string,
  outcome:
    | { readonly kind: "failure"; readonly message: string }
    | { readonly kind: "unknown"; readonly message: string },
): AuditCheck {
  return {
    id,
    requirement,
    state: outcome.kind === "failure" ? "fail" : "not_known",
    found: outcome.message,
  };
}

function failureMessage(containers: AuditResult["containers"], requiresWorkspace: boolean): string {
  if (requiresWorkspace && !containers.some((container) => container.role === "workspace")) {
    return "the list of containers has no main container";
  }
  if (containers.length === 0) {
    return "the list of containers is empty";
  }
  const parts: string[] = [];
  for (const container of containers) {
    if (container.checks.length === 0) {
      parts.push(`${container.name}: no checks`);
      continue;
    }
    for (const check of container.checks) {
      if (check.state !== "ok") {
        parts.push(`${container.name}: ${check.id}`);
      }
    }
  }
  return parts.join(", ");
}

export function createAudit(deps: AuditDeps): Audit {
  return async (targets: AuditTarget[]): Promise<Outcome<true, "audit_failed">> => {
    const kernelRequests = new Map<number, Promise<KernelResult>>();
    for (const [index, target] of targets.entries()) {
      if (target.role === "workspace") {
        kernelRequests.set(index, requestKernelReport(deps.kernelReport, target.name, deps.clock));
      }
    }

    const reports: Outcome<{ report: EngineReport; raw: unknown }, "absent" | "bad_report">[] = [];
    for (const target of targets) {
      reports.push(await readAuditReport(deps.engine, target.name));
    }
    let mainContainer: { id: string; name: string } | undefined;
    for (const [index, target] of targets.entries()) {
      if (target.role !== "workspace") {
        continue;
      }
      const read = reports[index];
      if (read === undefined || read.kind !== "success") {
        continue;
      }
      const id = read.value.report.Id;
      if (typeof id !== "string") {
        continue;
      }
      const rawName = read.value.report.Name;
      const name = typeof rawName === "string" ? rawName.replace(/^\//, "") : target.name;
      if (name === "") {
        continue;
      }
      mainContainer = { id, name };
      break;
    }

    const containers: AuditResult["containers"] = [];
    for (const [index, target] of targets.entries()) {
      const checks: AuditCheck[] = [];
      const read = reports[index];
      if (read === undefined) {
        continue;
      }
      switch (read.kind) {
        case "failure":
        case "unknown":
          checks.push(missingCheck("container", "ISO-24", read));
          break;
        case "success": {
          checks.push(...auditReport(target.role, read.value.report, mainContainer));
          const identity = await checkProfileIdentity(deps.engine, target.role, read.value.raw);
          switch (identity.kind) {
            case "failure":
            case "unknown":
              checks.push(missingCheck("seccomp-profile", "ISO-40", identity));
              break;
            case "success":
              checks.push({
                id: "seccomp-profile",
                requirement: "ISO-40",
                state: "ok",
                found: "the seccomp profile is the Manamurl profile",
              });
              break;
            default:
              return assertNever(identity);
          }
          const deviceMounts = await checkDeviceMounts(deps.engine, target.role, read.value.raw);
          switch (deviceMounts.kind) {
            case "success":
              checks.push(deviceMounts.value);
              break;
            case "failure":
            case "unknown":
              checks.push(missingCheck("device-mounts", "ISO-34", deviceMounts));
              break;
            default:
              return assertNever(deviceMounts);
          }
          break;
        }
        default:
          return assertNever(read);
      }

      if (target.role === "workspace") {
        const request = kernelRequests.get(index);
        if (request !== undefined) {
          const kernelResult = await request;
          switch (kernelResult.kind) {
            case "timeout":
              checks.push({
                id: "kernel-report",
                requirement: "ISO-42",
                state: "not_known",
                found: "no answer in 10 seconds",
              });
              break;
            case "answer": {
              const outcome = kernelResult.outcome;
              switch (outcome.kind) {
                case "success":
                  checks.push(...auditKernel(outcome.value));
                  break;
                case "failure":
                case "unknown":
                  checks.push(missingCheck("kernel-report", "ISO-36", outcome));
                  break;
                default:
                  return assertNever(outcome);
              }
              break;
            }
            default:
              return assertNever(kernelResult);
          }
        }
      }

      containers.push({ name: target.name, role: target.role, checks });
    }

    const requiresWorkspace = deps.requireWorkspace !== false;
    const hasWorkspace = targets.some((target) => target.role === "workspace");
    const passed =
      (!requiresWorkspace || hasWorkspace) &&
      containers.length > 0 &&
      containers.every(
        (container) =>
          container.checks.length > 0 && container.checks.every((check) => check.state === "ok"),
      );

    const result: AuditResult = { time: deps.clock.now(), passed, containers };
    const recorded = await deps.record(result);
    switch (recorded.kind) {
      case "failure":
      case "unknown":
        return failure("audit_failed", "the audit result is not saved");
      case "success":
        if (passed) {
          return success(true);
        }
        return failure("audit_failed", failureMessage(containers, requiresWorkspace));
      default:
        return assertNever(recorded);
    }
  };
}
