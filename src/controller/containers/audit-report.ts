import { z } from "zod";
import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { ContainerRole } from "./container-spec";
import type { HostEngine } from "./host-engine";

export type AuditCheck = {
  id: string;
  requirement: string;
  state: "ok" | "fail" | "not_known";
  found: string;
};

const engineReportSchema = z.object({
  Name: z.unknown().optional(),
  Config: z.object({
    User: z.unknown().optional(),
  }),
  HostConfig: z.object({
    Privileged: z.unknown().optional(),
  }),
});

export type EngineReport = z.infer<typeof engineReportSchema>;

const BAD_REPORT_TEXT = "the engine report is not readable";

function textOf(value: unknown): string {
  if (value === undefined) {
    return "absent";
  }
  if (typeof value === "string") {
    return value;
  }
  if (value === null) {
    return "null";
  }
  if (typeof value === "object") {
    return JSON.stringify(value) ?? String(value);
  }
  return String(value);
}

export function parseReport(raw: unknown): Outcome<EngineReport, "bad_report"> {
  const parsed = engineReportSchema.safeParse(raw);
  if (!parsed.success) {
    return failure("bad_report", BAD_REPORT_TEXT);
  }
  return success(parsed.data);
}

export function auditReport(role: ContainerRole, report: EngineReport): AuditCheck[] {
  void role;
  const privileged = report.HostConfig.Privileged;
  const user = report.Config.User;
  return [
    {
      id: "privileged",
      requirement: "ISO-25",
      state: privileged === false ? "ok" : "fail",
      found: textOf(privileged),
    },
    {
      id: "user",
      requirement: "ISO-26",
      state: user === "59000:59000" ? "ok" : "fail",
      found: textOf(user),
    },
  ];
}

export async function readAuditReport(
  engine: HostEngine,
  name: string,
): Promise<Outcome<{ report: EngineReport; raw: unknown }, "absent" | "bad_report">> {
  const inspected = await engine.inspect("container", name);
  switch (inspected.kind) {
    case "failure":
      return failure("bad_report", inspected.message);
    case "unknown":
      return inspected;
    case "success": {
      if (!inspected.value.found) {
        return failure("absent", `${name}: the engine has no such container`);
      }
      const raw = inspected.value.item;
      const parsed = parseReport(raw);
      switch (parsed.kind) {
        case "failure":
        case "unknown":
          return parsed;
        case "success":
          return success({ report: parsed.value, raw });
        default:
          return assertNever(parsed);
      }
    }
    default:
      return assertNever(inspected);
  }
}
