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
    CapAdd: z.unknown().optional(),
    CapDrop: z.unknown().optional(),
    BoundingCaps: z.unknown().optional(),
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

function capabilityName(name: string): string {
  const upper = name.toUpperCase();
  return upper.startsWith("CAP_") ? upper.slice(4) : upper;
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

type CapabilityField = { valid: boolean; names: string[] };

function capabilityField(present: boolean, value: unknown): CapabilityField {
  if (!present || value === null) {
    return { valid: true, names: [] };
  }
  if (!isTextList(value)) {
    return { valid: false, names: [] };
  }
  return { valid: true, names: value.map(capabilityName) };
}

function capabilityCheck(role: ContainerRole, report: EngineReport): AuditCheck {
  const hostConfig = report.HostConfig;
  const hasBoundingCaps = "BoundingCaps" in hostConfig;
  const capAdd = capabilityField("CapAdd" in hostConfig, hostConfig.CapAdd);
  const capDrop = capabilityField("CapDrop" in hostConfig, hostConfig.CapDrop);
  const bounding = capabilityField(hasBoundingCaps, hostConfig.BoundingCaps);
  const permitted = role === "engine" ? new Set(["SETUID", "SETGID"]) : new Set<string>();

  let ok =
    capAdd.valid &&
    capDrop.valid &&
    bounding.valid &&
    capAdd.names.every((name) => permitted.has(name)) &&
    bounding.names.every((name) => permitted.has(name));
  if (ok && !hasBoundingCaps && !capDrop.names.includes("ALL")) {
    ok = false;
  }

  return {
    id: "capabilities",
    requirement: "ISO-27",
    state: ok ? "ok" : "fail",
    found: `CapAdd ${textOf(hostConfig.CapAdd)}, CapDrop ${textOf(hostConfig.CapDrop)}, BoundingCaps ${
      hasBoundingCaps ? textOf(hostConfig.BoundingCaps) : "absent"
    }`,
  };
}

export function auditReport(role: ContainerRole, report: EngineReport): AuditCheck[] {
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
    capabilityCheck(role, report),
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
