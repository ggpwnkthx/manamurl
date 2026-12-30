import type { StateChanges } from "../../shared/link/state-event";
import { ABSENT, type Found, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import type { Controller } from "../components/start-controller";
import type { LinkStatus, WorkspaceLink } from "../transport/workspace-link";
import type { LifecycleDeps } from "./start";

export async function isControlled(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<boolean>> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return unknown("bad_answer", `There is no workspace ${workspaceId}.`);
  }
  const adopted = stored.item.lifecycle?.adopted === true;
  return success(!adopted);
}

export function linkOf(
  controller: Pick<Controller, "lifecycle">,
  workspaceId: string,
): Found<WorkspaceLink> {
  return controller.lifecycle.links.get(workspaceId);
}

export function openLink(
  controller: Pick<Controller, "lifecycle">,
  workspaceId: string,
): Found<WorkspaceLink> {
  const link = linkOf(controller, workspaceId);
  if (!link.found) {
    return ABSENT;
  }
  if (link.item.status().state !== "open") {
    return ABSENT;
  }
  return link;
}

export function onLinkStatus(
  controller: Pick<Controller, "lifecycle">,
  listener: (workspaceId: string, status: LinkStatus) => void,
): () => void {
  return controller.lifecycle.links.onStatus((workspaceId, status) => {
    listener(workspaceId, status);
  });
}

export function onLinkOpen(
  controller: Pick<Controller, "lifecycle">,
  listener: (workspaceId: string, link: WorkspaceLink) => void,
): () => void {
  return controller.lifecycle.links.onStatus((workspaceId, status) => {
    if (status.state !== "open") {
      return;
    }
    const link = linkOf(controller, workspaceId);
    if (link.found) {
      listener(workspaceId, link.item);
    }
  });
}

export function onStateEvent(
  controller: Pick<Controller, "lifecycle">,
  name: string,
  listener: (workspaceId: string, changes: StateChanges) => void,
): () => void {
  return controller.lifecycle.links.onStateEvent((workspaceId, eventName, changes) => {
    if (eventName === name) {
      listener(workspaceId, changes);
    }
  });
}
