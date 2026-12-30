import { assertNever } from "../../shared/bug";
import { type KernelStatus, parseKernelStatus } from "../../shared/kernel-status";
import { type Outcome, unknown } from "../../shared/outcome";
import type { AuditCheck } from "./audit-report";
import type { HostEngine } from "./host-engine";

export type KernelReportSource = (container: string) => Promise<Outcome<KernelStatus, string>>;

// The stand-in for the supervisor report (ISO-35) until M2-S5.
export function execKernelReport(engine: HostEngine): KernelReportSource {
  return async (container: string): Promise<Outcome<KernelStatus, string>> => {
    const result = await engine.run(["exec", container, "cat", "/proc/1/status"]);
    switch (result.kind) {
      case "failure":
        return result;
      case "unknown":
        return result;
      case "success": {
        if (result.value.exitCode === 0) {
          return parseKernelStatus(result.value.stdout);
        }
        return unknown("no_answer", "the kernel status could not be read", result.value.stderr);
      }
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
