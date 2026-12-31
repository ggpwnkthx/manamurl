import { assertNever } from "../../shared/bug";
import { ABSENT, failure, success, unknown } from "../../shared/outcome";
import {
  type ProjectRecord,
  projectKind,
  type WorkspaceRecord,
  workspaceKind,
} from "../../shared/records/projects";
import { removalKind } from "../../shared/records/runs";
import { readLabelData } from "../data-model/label-data";
import { uniqueWorkspaceName } from "../data-model/names";
import type { DiscoveryData } from "../data-model/object-labels";
import type { ContainerData } from "../engine-results/container-list";
import { publicationAfterRecovery } from "../store/recovery";
import type { LifecycleDeps } from "./start";

export const HARNESS_NAMES: ReadonlySet<string> = new Set(["claude"]);

const loggedRefusals = new WeakMap<LifecycleDeps, Set<string>>();

function logRefusalOnce(deps: LifecycleDeps, containerId: string, cause: string): void {
  let logged = loggedRefusals.get(deps);
  if (logged === undefined) {
    logged = new Set();
    loggedRefusals.set(deps, logged);
  }
  if (logged.has(containerId)) {
    return;
  }
  logged.add(containerId);
  deps.logger.log({
    level: "warn",
    event: "workspace.adoption_refused",
    message: "The labels of a workspace container are not usable.",
    code: "adoption-refused",
    cause,
  });
}

function limitedNetwork(data: DiscoveryData): {
  networkMode: "public" | "allowlist";
  allow: string[];
} {
  const values = data.values;
  if (values?.networkMode === "allowlist") {
    return { networkMode: "allowlist", allow: [...values.allow] };
  }
  return { networkMode: "public", allow: [] };
}

function limitedMainBranch(data: DiscoveryData): string {
  const value = data.values?.mainBranch;
  return value === undefined || value === "" ? data.branch : value;
}

function limitedPids(data: DiscoveryData): number {
  const value = data.values?.pids ?? 4096;
  return Math.min(4096, Math.max(256, value));
}

export function limitedProject(data: DiscoveryData, hostId: string): ProjectRecord {
  const network = limitedNetwork(data);
  return {
    id: data.projectId,
    name: data.projectName,
    source: data.source,
    settings: {
      mainBranch: limitedMainBranch(data), // LFC-36
      host: hostId, // LFC-36
      publish: publicationAfterRecovery(data.values?.publication), // LFC-36
      ports: [], // LFC-36
      nested: false, // LFC-36
      pids: limitedPids(data), // LFC-36
      networkMode: network.networkMode, // LFC-36
      allow: [...network.allow], // LFC-36
    },
    approvedAddresses: [],
  };
}

function startSettingsOf(
  data: DiscoveryData,
  hostId: string,
  hasEngineContainer: boolean,
): Record<string, unknown> {
  const network = limitedNetwork(data);
  return {
    host: hostId,
    harness: data.harness,
    model: "default",
    nested: hasEngineContainer,
    networkMode: network.networkMode,
    allow: [...network.allow],
    memoryMb: ABSENT,
    cpus: ABSENT,
    pids: limitedPids(data),
  };
}

function imageOf(container: ContainerData): string {
  const raw = container.raw;
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const config = (raw as Record<string, unknown>).Config;
    if (typeof config === "object" && config !== null && !Array.isArray(config)) {
      const image = (config as Record<string, unknown>).Image;
      if (typeof image === "string") {
        return image;
      }
    }
  }
  return container.image;
}

async function adoptOne(
  deps: LifecycleDeps,
  hostId: string,
  containers: readonly ContainerData[],
  container: ContainerData,
  data: DiscoveryData,
): Promise<void> {
  const group = containers.filter(
    (entry) => entry.labels["manamurl.workspace"] === data.workspaceId,
  );
  const gate = group.find((entry) => entry.labels["manamurl.role"] === "egress");
  const hasEngineContainer = group.some((entry) => entry.labels["manamurl.role"] === "engine");
  const workspaceImage = imageOf(container);
  const helperImage = gate === undefined ? workspaceImage : imageOf(gate);
  const projectRecord = limitedProject(data, hostId);
  const startSettings = startSettingsOf(data, hostId, hasEngineContainer);

  let downgraded = false;
  const result = await deps.store.transact<string>((tx) => {
    if (tx.get(workspaceKind, [data.workspaceId]).found) {
      return failure("exists", `The workspace ${data.workspaceId} already has a record.`);
    }
    if (tx.get(removalKind, [data.workspaceId]).found) {
      return failure("removed", `The workspace ${data.workspaceId} is being removed.`);
    }
    const workspaces = tx.list(workspaceKind).map((stored) => stored.value);
    const taken = new Set(workspaces.map((record) => record.name));
    const nameResult = uniqueWorkspaceName(data.workspaceName, taken);
    let name: string;
    switch (nameResult.kind) {
      case "success":
        name = nameResult.value;
        break;
      case "failure":
        return failure("bad_name", nameResult.message);
      case "unknown":
        return unknown(nameResult.cause, nameResult.message, nameResult.externalText);
      default:
        return assertNever(nameResult);
    }
    const requestedRole = data.role ?? "independent";
    let role: WorkspaceRecord["role"] = requestedRole;
    if (
      requestedRole === "orchestrator" &&
      workspaces.some(
        (record) => record.projectId === data.projectId && record.role === "orchestrator",
      )
    ) {
      role = "independent";
      downgraded = true;
    }
    if (!tx.get(projectKind, [data.projectId]).found) {
      tx.put(projectKind, projectRecord);
    }
    const workspace: WorkspaceRecord = {
      id: data.workspaceId,
      name,
      projectId: data.projectId,
      hostId,
      state: container.running ? "running" : "stopped",
      role,
      agentStartMark: "asked", // LFC-51
      branch: data.branch,
      baseCommit: data.baseCommit,
      startSettings,
      archived: false,
      pinned: false,
      lifecycle: {
        taskPrompt: "",
        attempt: 1,
        adopted: true,
        promptTyped: false,
        images: { workspace: workspaceImage, helper: helperImage },
        stateAt: deps.clock.now(),
      },
    };
    tx.put(workspaceKind, workspace);
    return success(true);
  });
  switch (result.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return;
    default:
      return assertNever(result);
  }
  if (downgraded) {
    deps.logger.log({
      level: "info",
      event: "workspace.adoption_role",
      message: "The workspace adopts the role independent.",
      workspace: data.workspaceId,
    });
  }
}

export async function adoptWorkspaces(
  deps: LifecycleDeps,
  hostId: string,
  containers: readonly ContainerData[],
): Promise<void> {
  const pending: { container: ContainerData; data: DiscoveryData }[] = [];
  for (const container of containers) {
    if (container.labels["manamurl.managed"] !== "1") {
      continue;
    }
    if (container.labels["manamurl.role"] !== "workspace") {
      continue;
    }
    const labelWorkspaceId = container.labels["manamurl.workspace"];
    if (labelWorkspaceId !== undefined) {
      if (deps.store.get(workspaceKind, [labelWorkspaceId]).found) {
        continue;
      }
      if (deps.store.get(removalKind, [labelWorkspaceId]).found) {
        continue;
      }
    }
    const read = readLabelData(container.labels, HARNESS_NAMES);
    switch (read.kind) {
      case "success":
        pending.push({ container, data: read.value });
        break;
      case "failure":
        logRefusalOnce(deps, container.id, read.message);
        break;
      case "unknown":
        logRefusalOnce(deps, container.id, read.message);
        break;
      default:
        return assertNever(read);
    }
  }
  await Promise.all(
    pending.map(async ({ container, data }) => {
      await adoptOne(deps, hostId, containers, container, data);
    }),
  );
}
