import type { KernelStatus } from "../../shared/kernel-status";
import type { Outcome } from "../../shared/outcome";
import { requestSupervisorReport } from "../transport/supervisor-report";
import type { WorkspaceLink } from "../transport/workspace-link";
import type { AuditCheck } from "./audit-report";

export type KernelReportSource = (container: string) => Promise<Outcome<KernelStatus, string>>;

export function linkKernelReport(link: WorkspaceLink): KernelReportSource {
  return (_container: string): Promise<Outcome<KernelStatus, string>> =>
    requestSupervisorReport(link);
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
