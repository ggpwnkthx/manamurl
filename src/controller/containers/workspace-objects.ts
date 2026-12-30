import { assertNever } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import {
  configLabel,
  type DiscoveryData,
  repositoryLabels,
  workspaceLabels,
} from "../data-model/object-labels";
import { repositoryVolumeName, workspaceNames } from "../data-model/object-names";
import type { GateReason } from "../network-access/gate-container";
import {
  ensureWorkspaceAccess,
  type WorkspaceAccess,
  type WorkspaceNetworkInput,
} from "../network-access/workspace-access";
import type { ResourceLimits } from "./container-spec";
import { type CreateReason, createContainer, startContainer } from "./create-container";
import type { HostEngine, HostEngineRefusal } from "./host-engine";
import { mainContainerSpec } from "./main-container";
import { labelDifference } from "./remove-object";
import { checkSeccompSupport } from "./seccomp-support";
import type { AuditTarget } from "./startup-sequence";
import { ensureVolume, type VolumeReason } from "./volumes";

export type ObjectReason = CreateReason | VolumeReason | GateReason | "seccomp-absent";

export type WorkspaceObjectsInput = {
  workspaceId: string;
  projectId: string;
  images: { workspace: string; helper: string };
  discovery: DiscoveryData;
  limits: ResourceLimits;
  network: WorkspaceNetworkInput;
  nestedEngine: boolean;
};

type ContainerDetails = {
  running: boolean;
  image: string;
  workspace: string | undefined;
};

function readContainerReport(name: string, item: unknown): Outcome<ContainerDetails, never> {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return unknownBadReport(name, "object");
  }
  const report = item as Record<string, unknown>;
  const state = report.State;
  if (typeof state !== "object" || state === null || Array.isArray(state)) {
    return unknownBadReport(name, "State.Running");
  }
  const running = (state as Record<string, unknown>).Running;
  if (typeof running !== "boolean") {
    return unknownBadReport(name, "State.Running");
  }
  const config = report.Config;
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    return unknownBadReport(name, "Config");
  }
  const configRecord = config as Record<string, unknown>;
  const image = configRecord.Image;
  if (typeof image !== "string") {
    return unknownBadReport(name, "Config.Image");
  }
  let workspace: string | undefined;
  const labels = configRecord.Labels;
  if (typeof labels === "object" && labels !== null && !Array.isArray(labels)) {
    const value = (labels as Record<string, unknown>)["manamurl.workspace"];
    if (typeof value === "string") {
      workspace = value;
    }
  }
  return success({ running, image, workspace });
}

function unknownBadReport(name: string, field: string): Outcome<never, never> {
  return unknown("bad_answer", `the inspect report of container ${name} has no ${field}`);
}

function nameInUse(name: string): Outcome<never, "name_in_use"> {
  return failure(
    "name_in_use",
    `${name}: a container with this name belongs to a different workspace`,
  );
}

function containerLabels(item: unknown): Record<string, string> {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return {};
  }
  const config = (item as Record<string, unknown>).Config;
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    return {};
  }
  const labels = (config as Record<string, unknown>).Labels;
  if (typeof labels !== "object" || labels === null || Array.isArray(labels)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(labels as Record<string, unknown>)) {
    if (typeof value === "string") {
      result[key] = value;
    }
  }
  return result;
}

export async function createWorkspaceObjects(
  engine: HostEngine,
  ids: IdSource,
  input: WorkspaceObjectsInput,
): Promise<Outcome<{ targets: AuditTarget[] }, ObjectReason>> {
  const seccomp = checkSeccompSupport(engine.facts);
  switch (seccomp.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return seccomp;
    default:
      return assertNever(seccomp);
  }
  const names = workspaceNames(input.workspaceId);
  const labels = workspaceLabels({
    workspaceId: input.workspaceId,
    projectId: input.projectId,
  });
  for (const volumeName of [names.codeVolume, names.homeVolume, names.ownerVolume]) {
    const ensured = await ensureVolume(engine, volumeName, labels);
    switch (ensured.kind) {
      case "success":
        break;
      case "failure":
      case "unknown":
        return ensured;
      default:
        return assertNever(ensured);
    }
  }
  const repository = await ensureVolume(
    engine,
    repositoryVolumeName(input.projectId),
    repositoryLabels(input.projectId),
  );
  switch (repository.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return repository;
    default:
      return assertNever(repository);
  }

  const makeMain = async (
    access: WorkspaceAccess,
  ): Promise<Outcome<{ targets: AuditTarget[] }, ObjectReason>> => {
    const config = configLabel(input.discovery);
    switch (config.kind) {
      case "failure":
      case "unknown":
        return config;
      case "success": {
        const spec = mainContainerSpec({
          workspaceId: input.workspaceId,
          projectId: input.projectId,
          image: input.images.workspace,
          limits: input.limits,
          configLabel: config.value,
          network: access.network,
          env: access.variables,
          nestedEngine: input.nestedEngine,
        });
        const created = await createContainer(engine, spec);
        switch (created.kind) {
          case "failure":
          case "unknown":
            return created;
          case "success":
            break;
          default:
            return assertNever(created);
        }
        const started = await startContainer(engine, names.main);
        switch (started.kind) {
          case "failure":
          case "unknown":
            return started;
          case "success":
            return success({
              targets:
                access.gate === undefined
                  ? [{ name: names.main, role: "workspace" as const }]
                  : [{ name: names.main, role: "workspace" as const }, access.gate],
            });
          default:
            return assertNever(started);
        }
      }
      default:
        return assertNever(config);
    }
  };

  const makeWithAccess = async (): Promise<Outcome<{ targets: AuditTarget[] }, ObjectReason>> => {
    const access = await ensureWorkspaceAccess(engine, ids, {
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      helperImage: input.images.helper,
      network: input.network,
    });
    switch (access.kind) {
      case "failure":
      case "unknown":
        return access;
      case "success":
        return await makeMain(access.value);
      default:
        return assertNever(access);
    }
  };

  const inspected = await engine.inspect("container", names.main);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      return inspected;
    case "success": {
      if (!inspected.value.found) {
        return await makeWithAccess();
      }
      const details = readContainerReport(names.main, inspected.value.item);
      switch (details.kind) {
        case "failure":
        case "unknown":
          return details;
        case "success": {
          const sameWorkspace = details.value.workspace === input.workspaceId;
          if (details.value.running) {
            if (sameWorkspace && details.value.image === input.images.workspace) {
              const gateInspected = await engine.inspect("container", names.gate);
              switch (gateInspected.kind) {
                case "failure":
                case "unknown":
                  return gateInspected;
                case "success": {
                  if (!gateInspected.value.found) {
                    return success({
                      targets: [{ name: names.main, role: "workspace" }],
                    });
                  }
                  const gateDetails = readContainerReport(names.gate, gateInspected.value.item);
                  switch (gateDetails.kind) {
                    case "failure":
                    case "unknown":
                      return gateDetails;
                    case "success":
                      return success({
                        targets: gateDetails.value.running
                          ? [
                              { name: names.main, role: "workspace" },
                              { name: names.gate, role: "egress" },
                            ]
                          : [{ name: names.main, role: "workspace" }],
                      });
                    default:
                      return assertNever(gateDetails);
                  }
                }
                default:
                  return assertNever(gateInspected);
              }
            }
            return nameInUse(names.main);
          }
          if (!sameWorkspace) {
            return nameInUse(names.main);
          }
          const removed = await engine.change(["rm", names.main]);
          switch (removed.kind) {
            case "failure":
            case "unknown":
              return removed;
            case "success":
              return await makeWithAccess();
            default:
              return assertNever(removed);
          }
        }
        default:
          return assertNever(details);
      }
    }
    default:
      return assertNever(inspected);
  }
}

export async function removeWorkspaceContainers(
  engine: HostEngine,
  workspaceId: string,
): Promise<Outcome<true, HostEngineRefusal | "labels_differ">> {
  const names = workspaceNames(workspaceId);
  for (const name of [names.engine, names.main, names.newGate, names.gate]) {
    const inspected = await engine.inspect("container", name);
    switch (inspected.kind) {
      case "failure":
      case "unknown":
        return inspected;
      case "success": {
        if (!inspected.value.found) {
          continue;
        }
        const difference = labelDifference(name, containerLabels(inspected.value.item), {
          "manamurl.workspace": workspaceId,
        });
        if (difference.found) {
          return failure("labels_differ", difference.item);
        }
        break;
      }
      default:
        return assertNever(inspected);
    }
    const stopped = await engine.change(["stop", "--time", "10", name]);
    switch (stopped.kind) {
      case "success":
        break;
      case "failure":
        if (stopped.reason === "absent") {
          continue;
        }
        return stopped;
      case "unknown": {
        const inspected = await engine.inspect("container", name);
        if (inspected.kind === "success" && !inspected.value.found) {
          continue;
        }
        return stopped;
      }
      default:
        return assertNever(stopped);
    }
    const removed = await engine.change(["rm", name]);
    switch (removed.kind) {
      case "success":
        break;
      case "failure":
        if (removed.reason === "absent") {
          continue;
        }
        return removed;
      case "unknown": {
        const inspected = await engine.inspect("container", name);
        if (inspected.kind === "success" && !inspected.value.found) {
          continue;
        }
        return removed;
      }
      default:
        return assertNever(removed);
    }
  }
  return success(true);
}
