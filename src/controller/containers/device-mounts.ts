import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { AuditCheck } from "./audit-report";
import type { ContainerRole } from "./container-spec";
import type { HostEngine } from "./host-engine";
import { readOciConfigText } from "./profile-identity";

const ENGINE_DEVICE_SOURCES = new Set(["/dev/net/tun", "/dev/fuse"]);

function field(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  return (value as Record<string, unknown>)[key];
}

function textOf(value: unknown): string {
  if (value === undefined) {
    return "absent";
  }
  if (typeof value === "string") {
    return value;
  }
  return String(value);
}

function check(state: AuditCheck["state"], found: string): Outcome<AuditCheck, never> {
  return success({
    id: "device-mounts",
    requirement: "ISO-34",
    state,
    found,
  });
}

function parseConfig(text: string): Outcome<unknown, "no_evidence"> {
  try {
    return success(JSON.parse(text));
  } catch {
    return failure("no_evidence", "the OCI configuration is not JSON");
  }
}

function isDevicePath(source: unknown): source is string {
  return typeof source === "string" && (source === "/dev" || source.startsWith("/dev/"));
}

function isRefusedMount(role: ContainerRole, mount: unknown): boolean {
  if (field(mount, "type") !== "bind") {
    return false;
  }
  const source = field(mount, "source");
  if (!isDevicePath(source)) {
    return false;
  }
  if (role === "engine" && ENGINE_DEVICE_SOURCES.has(source)) {
    return false;
  }
  return true;
}

export async function checkDeviceMounts(
  engine: HostEngine,
  role: ContainerRole,
  report: unknown,
): Promise<Outcome<AuditCheck, never>> {
  if (engine.facts.engine === "docker") {
    return check("ok", "the report has the devices");
  }

  const text = await readOciConfigText(engine, report);
  switch (text.kind) {
    case "failure":
      return check("fail", text.message);
    case "unknown":
      return check("not_known", text.message);
    case "success": {
      const config = parseConfig(text.value);
      switch (config.kind) {
        case "failure":
          return check("fail", config.message);
        case "unknown":
          return check("not_known", config.message);
        case "success": {
          const mounts = field(config.value, "mounts");
          if (!Array.isArray(mounts)) {
            return check("fail", "the OCI configuration has no mounts");
          }
          for (const mount of mounts) {
            if (isRefusedMount(role, mount)) {
              return check(
                "fail",
                `${textOf(field(mount, "source"))} ${textOf(field(mount, "destination"))}`,
              );
            }
          }
          return check("ok", `${mounts.length} mounts`);
        }
        default:
          return assertNever(config);
      }
    }
    default:
      return assertNever(text);
  }
}
