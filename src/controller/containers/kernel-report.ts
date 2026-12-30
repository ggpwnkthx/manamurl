import { assertNever } from "../../shared/bug";
import type { KernelStatus } from "../../shared/kernel-status";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { WorkspaceLink } from "../transport/workspace-link";
import type { AuditCheck } from "./audit-report";

export type KernelReportSource = (container: string) => Promise<Outcome<KernelStatus, string>>;

export function linkKernelReport(link: WorkspaceLink): KernelReportSource {
  return async (_container: string): Promise<Outcome<KernelStatus, string>> => {
    const result = await link.request("supervisor.report", {});
    switch (result.kind) {
      case "success":
        return success(result.value as KernelStatus);
      case "failure":
        return failure(result.reason, result.message);
      case "unknown":
        return unknown(result.cause, result.message, result.externalText);
      default:
        return assertNever(result);
    }
  };
}

const ZERO_CAPABILITIES = /^0+$/;

export function auditKernel(status: KernelStatus): AuditCheck[] {
  return [
    {
      id: "kernel-capabilities",
      requirement: "ISO-37",
      state:
        ZERO_CAPABILITIES.test(status.capEff) && ZERO_CAPABILITIES.test(status.capBnd)
          ? "ok"
          : "fail",
      found: `CapEff ${status.capEff}, CapBnd ${status.capBnd}`,
    },
    {
      id: "kernel-no-new-privileges",
      requirement: "ISO-38",
      state: status.noNewPrivs === "1" ? "ok" : "fail",
      found: `NoNewPrivs ${status.noNewPrivs}`,
    },
    {
      id: "kernel-seccomp",
      requirement: "ISO-39",
      state: status.seccomp === "2" ? "ok" : "fail",
      found: `Seccomp ${status.seccomp}`,
    },
  ];
}
