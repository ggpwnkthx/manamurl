import type { Known } from "../../shared/known";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../../shared/outcome";
import { hostKind } from "../../shared/records/hosts";
import type { ContainerData } from "../engine-results/container-list";
import { linkOf, openLink } from "../lifecycle/control";
import {
  ownerReadingsOf,
  readWorkspaceViews,
  type WorkspaceView,
} from "../lifecycle/workspace-view";
import type { WorkspaceLink } from "../transport/workspace-link";
import type { WorkspaceStatus } from "../transport/workspace-status";
import type { Controller } from "./start-controller";

export function linkToWorkspace(
  controller: Controller,
  workspaceId: string,
): Outcome<WorkspaceLink, "workspace-no-answer"> {
  const link = linkOf(controller, workspaceId);
  if (!link.found) {
    return failure("workspace-no-answer", "The workspace has no link.");
  }
  return success(link.item);
}

export function statusOf(controller: Controller, workspaceId: string): Found<WorkspaceStatus> {
  const link = openLink(controller, workspaceId);
  if (!link.found) {
    return ABSENT;
  }
  return found(link.item.workspaceStatus);
}

export function viewsOf(controller: Controller): WorkspaceView[] {
  const lists = new Map<
    string,
    { containers: Known<ContainerData[]>; lastAnswerAt: number | null }
  >();
  for (const stored of controller.store.list(hostKind)) {
    const hostId = stored.value.id;
    const status = controller.hosts.status(hostId);
    lists.set(hostId, {
      containers: status.containers,
      lastAnswerAt: status.lastGoodCheck ?? null,
    });
  }
  return readWorkspaceViews(controller.lifecycle, lists, ownerReadingsOf(controller.lifecycle));
}
