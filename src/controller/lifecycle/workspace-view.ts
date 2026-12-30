import { type Known, known, notKnown } from "../../shared/known";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { MainEnd } from "../../shared/records/lifecycle-data";
import { workspaceKind } from "../../shared/records/projects";
import type { ShownState } from "../../shared/shown-state";
import { shownState } from "../../shared/shown-state";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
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
};

function cleanLinkCause(cause: string): string {
  return stripControlCharacters(outsideText(cause, "service")).slice(0, LINK_CAUSE_LIMIT);
}

export function readWorkspaceViews(
  deps: LifecycleDeps,
  lists: ReadonlyMap<string, { containers: Known<ContainerData[]>; lastAnswerAt: number | null }>,
): WorkspaceView[] {
  const views: WorkspaceView[] = [];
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

    const shown = shownState({
      stored: record.state,
      adopted: record.lifecycle?.adopted ?? false,
      main,
      mainReadAt,
      link,
      linkCause,
      networkFault: record.networkFault === undefined ? null : { cause: record.networkFault.cause },
    });
    views.push({
      workspaceId: record.id,
      name: record.name,
      hostId: record.hostId,
      projectId: record.projectId,
      shown,
      explanation: record.explanation ?? null,
      mainEnd: record.lifecycle?.mainEnd ?? null,
    });
  }
  return views;
}
