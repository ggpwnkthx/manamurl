import { assertNever } from "../../shared/bug";
import { type Known, known, notKnown } from "../../shared/known";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { MainEnd } from "../../shared/records/lifecycle-data";
import { workspaceKind } from "../../shared/records/projects";
import type { ShownState } from "../../shared/shown-state";
import { shownState } from "../../shared/shown-state";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { ownIdentity } from "../store/controller-identity";
import { readOwnership } from "../store/ownership-record";
import { ownerPlace } from "./owner-place";
import type { LifecycleDeps } from "./start";

const NO_HOST_CHECK_CAUSE = "no host check since the start";
const LINK_CAUSE_LIMIT = 64;

export type WorkspaceView = {
  workspaceId: string;
  name: string;
  hostId: string;
  projectId: string;
  shown: ShownState;
  explanation: string | null;
  mainEnd: MainEnd | null;
  owner: Outcome<{ controllerId: string; controllerName: string } | null>;
  own: boolean;
};

export class OwnerReadings {
  private readonly readings = new Map<
    string,
    Outcome<{ controllerId: string; controllerName: string } | null>
  >();

  async read(deps: LifecycleDeps, workspaceId: string): Promise<void> {
    const place = ownerPlace(deps, workspaceId);
    switch (place.kind) {
      case "failure":
        this.readings.set(workspaceId, failure(place.reason, place.message, place.externalText));
        return;
      case "unknown":
        this.readings.set(workspaceId, unknown(place.cause, place.message, place.externalText));
        return;
      case "success":
        break;
      default:
        return assertNever(place);
    }
    const read = await readOwnership(place.value);
    switch (read.kind) {
      case "failure":
        this.readings.set(workspaceId, failure(read.reason, read.message, read.externalText));
        return;
      case "unknown":
        this.readings.set(workspaceId, unknown(read.cause, read.message, read.externalText));
        return;
      case "success":
        this.readings.set(
          workspaceId,
          read.value.found
            ? success({
                controllerId: read.value.item.controllerId,
                controllerName: read.value.item.controllerName,
              })
            : success(null),
        );
        return;
      default:
        return assertNever(read);
    }
  }

  get(workspaceId: string): Outcome<{ controllerId: string; controllerName: string } | null> {
    const reading = this.readings.get(workspaceId);
    if (reading === undefined) {
      return unknown("no_answer", "The owner was not read since the start.");
    }
    return reading;
  }
}

const readingsByDeps = new WeakMap<LifecycleDeps, OwnerReadings>();

export function ownerReadingsOf(deps: LifecycleDeps): OwnerReadings {
  let readings = readingsByDeps.get(deps);
  if (readings === undefined) {
    readings = new OwnerReadings();
    readingsByDeps.set(deps, readings);
  }
  return readings;
}

function cleanLinkCause(cause: string): string {
  return stripControlCharacters(outsideText(cause, "service")).slice(0, LINK_CAUSE_LIMIT);
}

export function readWorkspaceViews(
  deps: LifecycleDeps,
  lists: ReadonlyMap<string, { containers: Known<ContainerData[]>; lastAnswerAt: number | null }>,
  owners: OwnerReadings,
): WorkspaceView[] {
  const views: WorkspaceView[] = [];
  const own = ownIdentity(deps.store);
  for (const stored of deps.store.list(workspaceKind)) {
    const record = stored.value;
    const entry = lists.get(record.hostId);
    const containers: Known<ContainerData[]> =
      entry === undefined ? notKnown(NO_HOST_CHECK_CAUSE) : entry.containers;
    let main: Known<"running" | "stopped" | "absent">;
    let mainReadAt: number | null;
    if (containers.known) {
      const mainName = workspaceNames(record.id).main;
      const container = containers.value.find((candidate) => candidate.name === mainName);
      const mainState =
        container === undefined ? "absent" : container.running ? "running" : "stopped";
      main = known(mainState, containers.at);
      mainReadAt = containers.at;
    } else {
      main = notKnown(containers.cause);
      mainReadAt = entry === undefined ? null : entry.lastAnswerAt;
    }

    let link: "open" | "down" = "down";
    let linkCause: string | null = null;
    const foundLink = deps.links.get(record.id);
    if (foundLink.found) {
      const status = foundLink.item.status();
      if (status.state === "open") {
        link = "open";
      } else if (status.state === "down") {
        linkCause = status.cause === undefined ? null : cleanLinkCause(status.cause);
      }
    }

    const adopted = record.lifecycle?.adopted ?? false;
    const shown = shownState({
      stored: record.state,
      adopted,
      main,
      mainReadAt,
      link,
      linkCause,
      networkFault: record.networkFault === undefined ? null : { cause: record.networkFault.cause },
    });
    const owner = adopted
      ? owners.get(record.id)
      : success({ controllerId: own.controllerId, controllerName: own.controllerName });
    const ownWorkspace =
      owner.kind === "success" &&
      owner.value !== null &&
      owner.value.controllerId === own.controllerId;
    views.push({
      workspaceId: record.id,
      name: record.name,
      hostId: record.hostId,
      projectId: record.projectId,
      shown,
      explanation: record.explanation ?? null,
      mainEnd: record.lifecycle?.mainEnd ?? null,
      owner,
      own: ownWorkspace,
    });
  }
  return views;
}
