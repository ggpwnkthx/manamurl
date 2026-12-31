import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { ContainerSpec } from "../containers/container-spec";
import { createContainer, startContainer } from "../containers/create-container";
import type { HostEngine } from "../containers/host-engine";
import type { AuditTarget } from "../containers/startup-sequence";
import { ensureVolume } from "../containers/volumes";
import { workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import { proxyVariables } from "../network-access/workspace-access";

export const MINIMUM_ENGINE_PROCESSES = 2048; // NST-12

function labelOf(item: unknown, key: string): string | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const record = item as Record<string, unknown>;
  const candidates: unknown[] = [record.labels, record.Labels];
  const config = record.Config;
  if (typeof config === "object" && config !== null && !Array.isArray(config)) {
    const configRecord = config as Record<string, unknown>;
    candidates.push(configRecord.Labels, configRecord.labels);
  }
  for (const candidate of candidates) {
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      continue;
    }
    const value = (candidate as Record<string, unknown>)[key];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

export function engineContainerSpec(input: {
  workspaceId: string;
  projectId: string;
  image: string;
  processLimit: number;
  gateAddress: string | undefined;
}): ContainerSpec {
  const names = workspaceNames(input.workspaceId);
  return {
    name: names.engine,
    role: "engine",
    image: input.image,
    command: [],
    network: { kind: "container", name: names.main },
    volumes: [
      { name: names.codeVolume, at: "/workspace", readOnly: false },
      { name: names.engineVolume, at: "/storage", readOnly: false },
    ],
    tmpfs: [{ at: "/run" }, { at: "/tmp" }],
    limits: {
      processes: Math.max(MINIMUM_ENGINE_PROCESSES, input.processLimit),
    },
    labels: workspaceLabels({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      role: "engine",
    }),
    env: proxyVariables(input.gateAddress),
  };
}

export async function createEngineContainer(
  engine: HostEngine,
  input: Parameters<typeof engineContainerSpec>[0],
): Promise<Outcome<AuditTarget, string>> {
  const names = workspaceNames(input.workspaceId);
  const inspected = await engine.inspect("container", names.engine);
  let oldPresent = false;
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      return inspected;
    case "success": {
      if (inspected.value.found) {
        const owner = labelOf(inspected.value.item, "manamurl.workspace");
        if (owner !== input.workspaceId) {
          return failure(
            "name_in_use",
            `${names.engine}: a container with this name belongs to a different workspace`,
          );
        }
        oldPresent = true;
      }
      break;
    }
    default:
      return assertNever(inspected);
  }

  const volume = await ensureVolume(
    engine,
    names.engineVolume,
    workspaceLabels({ workspaceId: input.workspaceId, projectId: input.projectId }),
  );
  switch (volume.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return volume;
    default:
      return assertNever(volume);
  }

  if (oldPresent) {
    const removed = await engine.change(["rm", "--force", names.engine]);
    switch (removed.kind) {
      case "success":
        break;
      case "failure":
        if (removed.reason === "absent") {
          break;
        }
        return removed;
      case "unknown":
        return removed;
      default:
        return assertNever(removed);
    }
  }

  const created = await createContainer(engine, engineContainerSpec(input));
  switch (created.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return created;
    default:
      return assertNever(created);
  }

  const started = await startContainer(engine, names.engine);
  switch (started.kind) {
    case "success":
      return success({ name: names.engine, role: "engine" });
    case "failure":
    case "unknown":
      return started;
    default:
      return assertNever(started);
  }
}
