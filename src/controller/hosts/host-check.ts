import { z } from "zod";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { known, notKnown } from "../../shared/known";
import { CAUSE_TEXT } from "../../shared/outcome";
import { type ContainerData, listContainers } from "../engine-results/container-list";
import { type EngineAccess, parseJsonOutput, readEngine } from "../engine-results/engine";
import type { HostRecords } from "./host-records";
import type { HostStatus } from "./host-state";

export type ReconcileHost = (hostId: string, containers: readonly ContainerData[]) => Promise<void>;

export type CheckDeps = {
  records: HostRecords;
  clock: Clock;
  reconcile: ReconcileHost;
};

const VERSION_SCHEMA = z.record(z.string(), z.unknown());

function offlineStatus(status: HostStatus, cause: string): HostStatus {
  return {
    state: "offline",
    cause,
    containers: notKnown(cause),
    ...(status.lastGoodCheck === undefined ? {} : { lastGoodCheck: status.lastGoodCheck }),
  };
}

export async function checkHost(
  deps: CheckDeps,
  hostId: string,
  engine: EngineAccess,
  status: HostStatus,
): Promise<HostStatus> {
  const versionResult = await readEngine(engine, {
    args: ["version", "--format", "json"],
  });
  switch (versionResult.kind) {
    case "failure":
    case "unknown":
      return offlineStatus(status, versionResult.message);
    case "success": {
      if (!versionResult.value.found) {
        return offlineStatus(status, CAUSE_TEXT.bad_answer);
      }
      const parsed = parseJsonOutput(versionResult.value.item, VERSION_SCHEMA);
      switch (parsed.kind) {
        case "failure":
        case "unknown":
          return offlineStatus(status, parsed.message);
        case "success":
          break;
        default:
          return assertNever(parsed);
      }
      break;
    }
    default:
      return assertNever(versionResult);
  }

  const now = deps.clock.now();
  const onlineStatus: HostStatus = {
    state: "online",
    containers: status.containers,
    lastGoodCheck: now,
    ...(status.facts === undefined ? {} : { facts: status.facts }),
  };

  const updated = await deps.records.update(hostId, (old) => ({ ...old, lastGoodCheck: now }), {
    requested: false,
  });
  switch (updated.kind) {
    case "success":
    case "failure":
    case "unknown":
      break;
    default:
      return assertNever(updated);
  }

  const listResult = await listContainers(engine);
  switch (listResult.kind) {
    case "success": {
      const containers = listResult.value;
      const next: HostStatus = {
        ...onlineStatus,
        containers: known(containers, now),
      };
      await deps.reconcile(hostId, containers);
      return next;
    }
    case "failure":
    case "unknown":
      return { ...onlineStatus, containers: notKnown(listResult.message) };
    default:
      return assertNever(listResult);
  }
}
