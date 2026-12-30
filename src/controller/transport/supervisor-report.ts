import { assertNever } from "../../shared/bug";
import type { KernelStatus } from "../../shared/kernel-status";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { WorkspaceLink } from "./workspace-link";

const REPORT_METHOD = "supervisor.report";
const REPORT_LIMIT_MS = 10_000; // catalog

export async function requestSupervisorReport(link: WorkspaceLink): Promise<Outcome<KernelStatus>> {
  const result = await link.request(REPORT_METHOD, {}, REPORT_LIMIT_MS);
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
}
