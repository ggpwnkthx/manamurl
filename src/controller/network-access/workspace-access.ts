import { assertNever } from "../../shared/bug";
import type { GateRules } from "../../shared/gate-rules";
import type { IdSource } from "../../shared/id-source";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { ContainerNetwork } from "../containers/container-spec";
import type { HostEngine } from "../containers/host-engine";
import type { AuditTarget } from "../containers/startup-sequence";
import { networkLabels, workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import {
  createGate,
  ensureOutNetwork,
  GATE_OFFSET,
  type GateReason,
  MAIN_OFFSET,
} from "./gate-container";
import { addressAt, createNetwork } from "./workspace-network";

export type WorkspaceNetworkInput =
  { mode: "open" } | { mode: "public" | "allowlist"; rules: GateRules };

export type WorkspaceAccess = {
  subnet: string;
  network: ContainerNetwork;
  variables: Record<string, string>;
  gate: AuditTarget | undefined;
};

export function proxyVariables(gateAddress: string | undefined): Record<string, string> {
  if (gateAddress === undefined) {
    return {};
  }
  const proxy = `http://${gateAddress}:3128`;
  return {
    HTTP_PROXY: proxy,
    HTTPS_PROXY: proxy,
    http_proxy: proxy,
    https_proxy: proxy,
    NO_PROXY: "localhost,127.0.0.1,::1",
    no_proxy: "localhost,127.0.0.1,::1",
  };
}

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

export async function ensureWorkspaceAccess(
  engine: HostEngine,
  ids: IdSource,
  input: {
    workspaceId: string;
    projectId: string;
    helperImage: string;
    network: WorkspaceNetworkInput;
  },
): Promise<Outcome<WorkspaceAccess, GateReason>> {
  const names = workspaceNames(input.workspaceId);

  const networkInspected = await engine.inspect("network", names.network);
  switch (networkInspected.kind) {
    case "failure":
      return networkInspected;
    case "unknown":
      return networkInspected;
    case "success":
      break;
    default:
      return assertNever(networkInspected);
  }

  const gateInspected = await engine.inspect("container", names.gate);
  switch (gateInspected.kind) {
    case "failure":
      return gateInspected;
    case "unknown":
      return gateInspected;
    case "success":
      break;
    default:
      return assertNever(gateInspected);
  }

  if (networkInspected.value.found) {
    const owner = labelOf(networkInspected.value.item, "manamurl.workspace");
    if (owner !== undefined && owner !== input.workspaceId) {
      return failure(
        "name_in_use",
        `${names.network}: a network with this name belongs to a different workspace`,
      );
    }
  }
  if (gateInspected.value.found) {
    const owner = labelOf(gateInspected.value.item, "manamurl.workspace");
    if (owner !== undefined && owner !== input.workspaceId) {
      return failure(
        "name_in_use",
        `${names.gate}: a container with this name belongs to a different workspace`,
      );
    }
  }

  if (gateInspected.value.found) {
    const stopped = await engine.change(["stop", names.gate]);
    switch (stopped.kind) {
      case "failure":
      case "unknown":
        return stopped;
      case "success":
        break;
      default:
        return assertNever(stopped);
    }
    const removed = await engine.change(["rm", names.gate]);
    switch (removed.kind) {
      case "failure":
      case "unknown":
        return removed;
      case "success":
        break;
      default:
        return assertNever(removed);
    }
  }
  if (networkInspected.value.found) {
    const removed = await engine.change(["network", "rm", names.network]);
    switch (removed.kind) {
      case "failure":
      case "unknown":
        return removed;
      case "success":
        break;
      default:
        return assertNever(removed);
    }
  }

  const internal = input.network.mode !== "open";
  const created = await createNetwork(engine, ids, {
    name: names.network,
    internal,
    labels: (subnet) =>
      networkLabels({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        subnet,
      }),
  });
  switch (created.kind) {
    case "failure":
    case "unknown":
      return created;
    case "success":
      break;
    default:
      return assertNever(created);
  }

  const subnet = created.value.subnet;
  const open = input.network.mode === "open";
  if (input.network.mode !== "open") {
    const out = await ensureOutNetwork(engine, ids);
    switch (out.kind) {
      case "failure":
      case "unknown":
        return out;
      case "success":
        break;
      default:
        return assertNever(out);
    }
    const gate = await createGate(engine, {
      name: names.gate,
      network: names.network,
      subnet,
      offset: GATE_OFFSET,
      image: input.helperImage,
      rules: input.network.rules,
      labels: workspaceLabels({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        role: "egress",
      }),
    });
    switch (gate.kind) {
      case "failure":
      case "unknown":
        return gate;
      case "success":
        break;
      default:
        return assertNever(gate);
    }
  }

  return success({
    subnet,
    network: {
      kind: "network",
      name: names.network,
      address: addressAt(subnet, MAIN_OFFSET),
    },
    variables: open ? {} : proxyVariables(addressAt(subnet, GATE_OFFSET)),
    gate: open ? undefined : { name: names.gate, role: "egress" },
  });
}
