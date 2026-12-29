import { z } from "zod";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { known, notKnown } from "../../shared/known";
import { CAUSE_TEXT } from "../../shared/outcome";
import { type ContainerData, listContainers } from "../engine-results/container-list";
import { type EngineAccess, parseJsonOutput, readEngine } from "../engine-results/engine";
import type { HostRecords } from "./host-records";
import type { HostStatus } from "./host-state";
import { readLoad } from "./load";

export type ReconcileHost = (hostId: string, containers: readonly ContainerData[]) => Promise<void>;

export type CheckDeps = {
  records: HostRecords;
  clock: Clock;
  reconcile: ReconcileHost;
  starts: (hostId: string) => { inProgress: number; failedInLastHour: number };
};

type CheckDepsWithoutStarts = Omit<CheckDeps, "starts">;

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
): Promise<HostStatus>;
export async function checkHost(
  deps: CheckDepsWithoutStarts,
  hostId: string,
  engine: EngineAccess,
  status: HostStatus,
): Promise<HostStatus>;
export async function checkHost(
  deps: CheckDepsWithoutStarts & { starts?: CheckDeps["starts"] },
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
  let withContainers: HostStatus;
  switch (listResult.kind) {
    case "success": {
      const containers = listResult.value;
      withContainers = {
        ...onlineStatus,
        containers: known(containers, now),
      };
      await deps.reconcile(hostId, containers);
      break;
    }
    case "failure":
    case "unknown":
      withContainers = { ...onlineStatus, containers: notKnown(listResult.message) };
      break;
    default:
      return assertNever(listResult);
  }

  const volumeLocation =
    status.facts === undefined
      ? notKnown("the location of the volumes is not known")
      : status.facts.engine.volumeLocation;
  const starts = deps.starts ?? (() => ({ inProgress: 0, failedInLastHour: 0 }));
  const load = await readLoad(engine.route, deps.clock, volumeLocation, starts(hostId));
  return { ...withContainers, load };
}
