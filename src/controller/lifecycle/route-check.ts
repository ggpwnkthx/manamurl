import { assertNever } from "../../shared/bug";
import { workspaceKind } from "../../shared/records/projects";
import { workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import { checkRoute, repairGate, updateNetworkFault } from "../network-access/network-fault";
import { addressAt } from "../network-access/workspace-network";
import type { LifecycleDeps } from "./start";
import { networkInputOf } from "./start";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readLabels(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const config = value.Config;
  const candidates: unknown[] = [
    value.Labels,
    value.labels,
    ...(isRecord(config) ? [config.Labels, config.labels] : []),
  ];
  for (const candidate of candidates) {
    if (!isRecord(candidate)) {
      continue;
    }
    const labels: Record<string, string> = {};
    let readable = true;
    for (const [key, entry] of Object.entries(candidate)) {
      if (typeof entry !== "string") {
        readable = false;
        break;
      }
      labels[key] = entry;
    }
    if (readable) {
      return labels;
    }
  }
  return undefined;
}

function readSubnet(item: unknown): string | undefined {
  const labels = readLabels(item);
  if (labels === undefined) {
    return undefined;
  }
  const subnet = labels["manamurl.subnet"];
  return subnet === undefined || subnet.length === 0 ? undefined : subnet;
}

export async function checkWorkspaceRoutes(deps: LifecycleDeps, hostId: string): Promise<void> {
  const hostResult = deps.hostOf(hostId);
  if (hostResult.kind !== "success") {
    return;
  }
  const host = hostResult.value;
  const candidates = deps.store
    .list(workspaceKind)
    .map((entry) => entry.value)
    .filter(
      (record) =>
        record.hostId === hostId &&
        record.state === "running" &&
        record.lifecycle?.adopted !== true &&
        !record.archived &&
        !deps.locks.busy(record.id).found &&
        record.startSettings.networkMode !== "open",
    );

  await Promise.all(
    candidates.map(async (candidate) => {
      try {
        await deps.locks.run(candidate.id, "route", async () => {
          const stored = deps.store.get(workspaceKind, [candidate.id]);
          if (!stored.found) {
            return;
          }
          const record = stored.item;
          if (record.state !== "running" || record.archived || record.lifecycle?.adopted === true) {
            return;
          }

          const networkInput = networkInputOf(deps, record);
          switch (networkInput.kind) {
            case "success":
              break;
            case "failure":
            case "unknown":
              deps.logger.log({
                level: "warn",
                event: "workspace.route_check_skipped",
                message: `The route check of workspace ${record.id} was skipped.`,
                workspace: record.id,
                host: hostId,
                code: "route-check-skipped",
                cause: networkInput.message,
              });
              return;
            default:
              return assertNever(networkInput);
          }
          if (networkInput.value.mode === "open") {
            return;
          }

          const images = record.lifecycle?.images;
          if (images === undefined) {
            deps.logger.log({
              level: "warn",
              event: "workspace.route_check_skipped",
              message: `The route check of workspace ${record.id} was skipped.`,
              workspace: record.id,
              host: hostId,
              code: "route-check-skipped",
              cause: `The workspace ${record.id} has no images.`,
            });
            return;
          }

          const names = workspaceNames(record.id);
          const inspected = await host.engine.inspect("network", names.network);
          let subnet: string | undefined;
          switch (inspected.kind) {
            case "success":
              if (!inspected.value.found) {
                return;
              }
              subnet = readSubnet(inspected.value.item);
              break;
            case "failure":
            case "unknown":
              return;
            default:
              return assertNever(inspected);
          }
          if (subnet === undefined) {
            return;
          }

          await repairGate(host.engine, {
            name: names.gate,
            network: names.network,
            subnet,
            offset: 2,
            image: images.helper,
            rules: networkInput.value.rules,
            labels: workspaceLabels({
              workspaceId: record.id,
              projectId: record.projectId,
              role: "egress",
            }),
          });

          const route = await checkRoute(host.engine, {
            gate: names.gate,
            network: names.network,
            address: addressAt(subnet, 2),
          });
          const saved = await updateNetworkFault(deps.store, record.id, route);
          switch (saved.kind) {
            case "success":
              break;
            case "failure":
            case "unknown":
              deps.logger.log({
                level: "warn",
                event: "workspace.route_fault_not_saved",
                message: `The route fault of workspace ${record.id} was not saved.`,
                workspace: record.id,
                host: hostId,
                code: "not-saved",
                cause: saved.message,
              });
              break;
            default:
              return assertNever(saved);
          }
        });
      } catch (error) {
        deps.logger.log({
          level: "error",
          event: "workspace.route_check_failed",
          message: `The route check of workspace ${candidate.id} failed with an error.`,
          workspace: candidate.id,
          host: hostId,
          code: "internal-error",
          cause: error instanceof Error ? error.message : String(error),
        });
      }
    }),
  );
}
