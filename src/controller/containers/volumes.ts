import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostEngine, HostEngineRefusal } from "./host-engine";

export type VolumeReason = "bad_volume" | "labels_differ" | HostEngineRefusal;

const VOLUME_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;

function readLabels(item: unknown): Record<string, string> | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const labels = (item as Record<string, unknown>).Labels;
  if (labels === undefined || labels === null) {
    return {};
  }
  if (typeof labels !== "object" || Array.isArray(labels)) {
    return undefined;
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(labels as Record<string, unknown>)) {
    if (typeof value !== "string") {
      return undefined;
    }
    result[key] = value;
  }
  return result;
}

export async function ensureVolume(
  engine: HostEngine,
  name: string,
  labels: Record<string, string>,
): Promise<Outcome<true, VolumeReason>> {
  if (!VOLUME_NAME.test(name)) {
    return failure("bad_volume", `${name} is not a volume name`);
  }
  const inspected = await engine.inspect("volume", name);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      return inspected;
    case "success": {
      if (inspected.value.found) {
        const existing = readLabels(inspected.value.item);
        if (existing === undefined) {
          return unknown("bad_answer", `the inspect report of volume ${name} has no Labels`);
        }
        for (const [key, expected] of Object.entries(labels)) {
          const value = existing[key] ?? "absent";
          if (value !== expected) {
            return failure(
              "labels_differ",
              `${name}: the label ${key} is ${value} and not ${expected}. Examine the object and remove it with the engine if you do not need it.`,
            );
          }
        }
        return success(true);
      }
      const createArgs = [
        "volume",
        "create",
        ...Object.entries(labels).flatMap(([key, value]) => ["--label", `${key}=${value}`]),
        name,
      ];
      const created = await engine.change(createArgs);
      switch (created.kind) {
        case "failure":
          return created;
        case "success":
          return success(true);
        case "unknown": {
          const after = await engine.inspect("volume", name);
          switch (after.kind) {
            case "failure":
            case "unknown":
              return after;
            case "success": {
              if (after.value.found) {
                return success(true);
              }
              return failure("refused", "the engine did not make the volume");
            }
            default:
              return assertNever(after);
          }
        }
        default:
          return assertNever(created);
      }
    }
    default:
      return assertNever(inspected);
  }
}
