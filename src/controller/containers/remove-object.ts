import { assertNever } from "../../shared/bug";
import {
  ABSENT,
  type Found,
  failure,
  found,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import { repositoryLabels, workspaceLabels } from "../data-model/object-labels";
import { repositoryVolumeName } from "../data-model/object-names";
import type { HostEngine, HostEngineRefusal } from "./host-engine";

export type RemovalReason = "labels_differ" | "in_use" | HostEngineRefusal;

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

export function labelDifference(
  name: string,
  labels: Record<string, string>,
  expected: Record<string, string>,
): Found<string> {
  for (const [key, expectedValue] of Object.entries(expected)) {
    const value = labels[key] ?? "absent";
    if (value !== expectedValue) {
      return found(
        `${name}: the label ${key} is ${value} and not ${expectedValue}. Examine the object and remove it with the engine if you do not need it.`,
      );
    }
  }
  return ABSENT;
}

async function removeVolume(
  engine: HostEngine,
  name: string,
): Promise<Outcome<"removed", "in_use" | HostEngineRefusal>> {
  const removed = await engine.change(["volume", "rm", name]);
  switch (removed.kind) {
    case "success":
      return success("removed");
    case "failure":
      if (removed.reason === "object_in_use") {
        return failure("in_use", `${name}: the volume is in use by a container`);
      }
      return removed;
    case "unknown": {
      const after = await engine.inspect("volume", name);
      if (after.kind === "success" && !after.value.found) {
        return success("removed");
      }
      return removed;
    }
    default:
      return assertNever(removed);
  }
}

export async function removeWorkspaceVolume(
  engine: HostEngine,
  name: string,
  expected: { workspaceId: string; projectId: string },
): Promise<Outcome<"removed" | "absent", RemovalReason>> {
  const inspected = await engine.inspect("volume", name);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      return inspected;
    case "success": {
      if (!inspected.value.found) {
        return success("absent");
      }
      const labels = readLabels(inspected.value.item);
      if (labels === undefined) {
        return unknown("bad_answer", `the inspect report of volume ${name} has no Labels`);
      }
      const difference = labelDifference(
        name,
        labels,
        workspaceLabels({
          workspaceId: expected.workspaceId,
          projectId: expected.projectId,
        }),
      );
      if (difference.found) {
        return failure("labels_differ", difference.item);
      }
      return await removeVolume(engine, name);
    }
    default:
      return assertNever(inspected);
  }
}

export async function removeRepositoryVolume(
  engine: HostEngine,
  projectId: string,
): Promise<Outcome<"removed" | "absent", RemovalReason>> {
  const name = repositoryVolumeName(projectId);
  const inspected = await engine.inspect("volume", name);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      return inspected;
    case "success": {
      if (!inspected.value.found) {
        return success("absent");
      }
      const labels = readLabels(inspected.value.item);
      if (labels === undefined) {
        return unknown("bad_answer", `the inspect report of volume ${name} has no Labels`);
      }
      const difference = labelDifference(name, labels, repositoryLabels(projectId));
      if (difference.found) {
        return failure("labels_differ", difference.item);
      }
      const listed = await engine.read([
        "ps",
        "--all",
        "--filter",
        `volume=${name}`,
        "--format",
        "{{.Names}}",
      ]);
      switch (listed.kind) {
        case "failure":
          return unknown("bad_answer", listed.message);
        case "unknown":
          return listed;
        case "success": {
          const names = listed.value.stdout
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0);
          if (names.length > 0) {
            return failure("in_use", `${name} is in use by ${names.join(", ")}`);
          }
          return await removeVolume(engine, name);
        }
        default:
          return assertNever(listed);
      }
    }
    default:
      return assertNever(inspected);
  }
}
