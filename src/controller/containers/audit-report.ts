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

const mountSchema = z.object({
  Type: z.unknown().optional(),
  Source: z.unknown().optional(),
  Destination: z.unknown().optional(),
});

const engineReportSchema = z.object({
  Name: z.unknown().optional(),
  Config: z.object({
    User: z.unknown().optional(),
  }),
  BoundingCaps: z.unknown().optional(),
  Mounts: z.array(mountSchema).optional(),
  HostConfig: z.object({
    Privileged: z.unknown().optional(),
    CapAdd: z.unknown().optional(),
    CapDrop: z.unknown().optional(),
    SecurityOpt: z.unknown().optional(),
    ReadonlyRootfs: z.unknown().optional(),
    Devices: z.unknown().optional(),
    PidMode: z.unknown().optional(),
    IpcMode: z.unknown().optional(),
    UsernsMode: z.unknown().optional(),
    UTSMode: z.unknown().optional(),
    NetworkMode: z.unknown().optional(),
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
  const hasBoundingCaps = "BoundingCaps" in report;
  const capAdd = capabilityField("CapAdd" in hostConfig, hostConfig.CapAdd);
  const capDrop = capabilityField("CapDrop" in hostConfig, hostConfig.CapDrop);
  const bounding = capabilityField(hasBoundingCaps, report.BoundingCaps);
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
      hasBoundingCaps ? textOf(report.BoundingCaps) : "absent"
    }`,
  };
}

const NO_NEW_PRIVILEGES_VALUES = new Set([
  "no-new-privileges",
  "no-new-privileges:true",
  "no-new-privileges=true",
]);

const ENGINE_DEVICE_PATHS = new Set(["/dev/net/tun", "/dev/fuse"]);

function noNewPrivilegesCheck(report: EngineReport): AuditCheck {
  const securityOpt = report.HostConfig.SecurityOpt;
  const ok =
    Array.isArray(securityOpt) &&
    securityOpt.some((entry) => typeof entry === "string" && NO_NEW_PRIVILEGES_VALUES.has(entry));
  return {
    id: "no-new-privileges",
    requirement: "ISO-29",
    state: ok ? "ok" : "fail",
    found: textOf(securityOpt),
  };
}

const NAMESPACE_CHECKS = [
  { field: "PidMode", id: "namespace-pid" },
  { field: "IpcMode", id: "namespace-ipc" },
  { field: "UsernsMode", id: "namespace-user" },
  { field: "UTSMode", id: "namespace-uts" },
  { field: "NetworkMode", id: "namespace-network" },
] as const; // ISO-32

function namespaceCheck(
  hostConfig: EngineReport["HostConfig"],
  field: (typeof NAMESPACE_CHECKS)[number]["field"],
  id: string,
): AuditCheck {
  const value = hostConfig[field];
  let ok = false;
  if (typeof value === "string") {
    const lower = value.toLowerCase();
    ok = lower !== "host" && !lower.startsWith("host:");
  }
  return {
    id,
    requirement: "ISO-32",
    state: ok ? "ok" : "fail",
    found: textOf(value),
  };
}

function readOnlyRootCheck(report: EngineReport): AuditCheck {
  const value = report.HostConfig.ReadonlyRootfs;
  return {
    id: "read-only-root",
    requirement: "ISO-33",
    state: value === true ? "ok" : "fail",
    found: textOf(value),
  };
}

function engineDeviceAllowed(entry: unknown): boolean {
  if (typeof entry !== "object" || entry === null || !("PathOnHost" in entry)) {
    return false;
  }
  const path = (entry as { PathOnHost?: unknown }).PathOnHost;
  return typeof path === "string" && ENGINE_DEVICE_PATHS.has(path);
}

function devicesCheck(role: ContainerRole, report: EngineReport): AuditCheck {
  const present = "Devices" in report.HostConfig && report.HostConfig.Devices !== undefined;
  const devices = report.HostConfig.Devices;
  let ok = false;
  if (present) {
    if (devices === null || (Array.isArray(devices) && devices.length === 0)) {
      ok = true;
    } else if (role === "engine" && Array.isArray(devices)) {
      ok = devices.every(engineDeviceAllowed);
    }
  }
  return {
    id: "devices",
    requirement: "ISO-34",
    state: ok ? "ok" : "fail",
    found: present ? textOf(devices) : "absent",
  };
}

const SOCKET_SUFFIX = ".sock";
export const SOCKET_NAMES = ["docker", "podman", "containerd", "crio"].map(
  (name) => `${name}${SOCKET_SUFFIX}`,
); // ISO-31

const ALLOWED_MOUNT_TYPES = new Set(["volume", "tmpfs"]);

type MountEntry = { Type?: unknown; Source?: unknown; Destination?: unknown };

function mountFound(mount: MountEntry): string {
  return `${textOf(mount.Type)} ${textOf(mount.Source)} ${textOf(mount.Destination)}`;
}

function mountTypesCheck(report: EngineReport): AuditCheck {
  const mounts = report.Mounts;
  if (mounts === undefined) {
    return { id: "mount-types", requirement: "ISO-30", state: "fail", found: "absent" };
  }
  const refused = mounts.find(
    (mount) => typeof mount.Type !== "string" || !ALLOWED_MOUNT_TYPES.has(mount.Type),
  );
  if (refused !== undefined) {
    return { id: "mount-types", requirement: "ISO-30", state: "fail", found: mountFound(refused) };
  }
  return {
    id: "mount-types",
    requirement: "ISO-30",
    state: "ok",
    found: `${mounts.length} mounts`,
  };
}

function containsSocketName(value: unknown): boolean {
  return typeof value === "string" && SOCKET_NAMES.some((name) => value.includes(name));
}

function socketsCheck(report: EngineReport): AuditCheck {
  const mounts = report.Mounts ?? [];
  const refused = mounts.find(
    (mount) => containsSocketName(mount.Source) || containsSocketName(mount.Destination),
  );
  if (refused !== undefined) {
    return { id: "sockets", requirement: "ISO-31", state: "fail", found: mountFound(refused) };
  }
  return { id: "sockets", requirement: "ISO-31", state: "ok", found: `${mounts.length} mounts` };
}

export function auditReport(role: ContainerRole, report: EngineReport): AuditCheck[] {
  const privileged = report.HostConfig.Privileged;
  const user = report.Config.User;
  const checks: AuditCheck[] = [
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
  checks.push(
    ...NAMESPACE_CHECKS.map(({ field, id }) => namespaceCheck(report.HostConfig, field, id)),
  );
  if (role !== "engine") {
    checks.push(noNewPrivilegesCheck(report));
  }
  checks.push(readOnlyRootCheck(report), devicesCheck(role, report));
  checks.push(mountTypesCheck(report), socketsCheck(report));
  return checks;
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
