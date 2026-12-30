import { assertNever } from "../../shared/bug";
import type { StateChanges } from "../../shared/link/state-event";
import { ABSENT, type Found, failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import type { Controller } from "../components/start-controller";
import { ownIdentity } from "../store/controller-identity";
import { type OwnerPlace, readOwnership } from "../store/ownership-record";
import type { LinkStatus, WorkspaceLink } from "../transport/workspace-link";
import { ownerPlace } from "./owner-place";
import type { LifecycleDeps } from "./start";
import { ADOPTED_MESSAGE } from "./transitions";

export async function checkControl(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<true, "adopted" | "not_owner" | "no_record">> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("no_record", `There is no workspace ${workspaceId}.`);
  }
  const record = stored.item;
  if (record.lifecycle?.adopted === true) {
    return failure("adopted", ADOPTED_MESSAGE);
  }
  let place: OwnerPlace;
  if (record.lifecycle?.images !== undefined) {
    const placeResult = ownerPlace(deps, workspaceId);
    switch (placeResult.kind) {
      case "failure":
        return failure("no_record", placeResult.message, placeResult.externalText);
      case "unknown":
        return unknown(placeResult.cause, placeResult.message, placeResult.externalText);
      case "success":
        place = placeResult.value;
        break;
      default:
        return assertNever(placeResult);
    }
  } else if (record.agentStartMark === "none" && record.state !== "creating") {
    return success(true);
  } else {
    const hostResult = deps.hostOf(record.hostId);
    switch (hostResult.kind) {
      case "failure":
        return failure("no_record", hostResult.message, hostResult.externalText);
      case "unknown":
        return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
      case "success":
        place = {
          engine: hostResult.value.engine,
          ids: deps.ids,
          helperImage: "",
          workspaceId,
          projectId: record.projectId,
        };
        break;
      default:
        return assertNever(hostResult);
    }
  }
  const ownership = await readOwnership(place);
  switch (ownership.kind) {
    case "failure":
      return unknown("no_answer", ownership.message, ownership.externalText);
    case "unknown":
      return unknown(ownership.cause, ownership.message, ownership.externalText);
    case "success": {
      if (!ownership.value.found) {
        if (record.agentStartMark === "none" && record.state !== "creating") {
          return success(true);
        }
        return failure("no_record", `The workspace ${workspaceId} has no ownership record.`);
      }
      const identity = ownIdentity(deps.store);
      if (ownership.value.item.controllerId === identity.controllerId) {
        return success(true);
      }
      return failure(
        "not_owner",
        `The controller ${ownership.value.item.controllerName} controls this workspace.`,
      );
    }
    default:
      return assertNever(ownership);
  }
}

export async function isControlled(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<boolean>> {
  const checked = await checkControl(deps, workspaceId);
  switch (checked.kind) {
    case "success":
      return success(true);
    case "failure":
      return success(false);
    case "unknown":
      return unknown(checked.cause, checked.message, checked.externalText);
    default:
      return assertNever(checked);
  }
}

export async function runControlled<T>(
  deps: LifecycleDeps,
  workspaceId: string,
  sequence: string,
  work: (signal: AbortSignal) => Promise<Outcome<T, string>>,
): Promise<Outcome<T, string>> {
  return await deps.locks.run(workspaceId, sequence, async (signal) => {
    const checked = await checkControl(deps, workspaceId);
    switch (checked.kind) {
      case "success":
        return await work(signal);
      case "unknown":
        return unknown(checked.cause, checked.message, checked.externalText);
      case "failure": {
        if (checked.reason === "no_record") {
          const stored = deps.store.get(workspaceKind, [workspaceId]);
          if (
            stored.found &&
            stored.item.state === "creating" &&
            stored.item.agentStartMark === "none"
          ) {
            return await work(signal);
          }
        }
        return failure(checked.reason, checked.message, checked.externalText);
      }
      default:
        return assertNever(checked);
    }
  });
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
