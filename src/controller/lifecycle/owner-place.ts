import { assertNever, Bug } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { ownIdentity } from "../store/controller-identity";
import { type OwnerPlace, readOwnership, writeOwnership } from "../store/ownership-record";
import type { LifecycleDeps } from "./start";

export function ownerPlace(deps: LifecycleDeps, workspaceId: string): Outcome<OwnerPlace, string> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${workspaceId}.`);
  }
  const record = stored.item;
  const images = record.lifecycle?.images;
  if (images === undefined) {
    throw new Bug(`The workspace ${workspaceId} has no images before the containers step.`);
  }
  const hostResult = deps.hostOf(record.hostId);
  switch (hostResult.kind) {
    case "failure":
      return failure(hostResult.reason, hostResult.message, hostResult.externalText);
    case "unknown":
      return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
    case "success":
      return success({
        engine: hostResult.value.engine,
        ids: deps.ids,
        helperImage: images.helper,
        workspaceId,
        projectId: record.projectId,
      });
    default:
      return assertNever(hostResult);
  }
}

export async function giveOwner(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<true, "other_owner">> {
  const made = ownerPlace(deps, workspaceId);
  switch (made.kind) {
    case "failure":
      return unknown("no_answer", made.message, made.externalText);
    case "unknown":
      return unknown(made.cause, made.message, made.externalText);
    case "success":
      break;
    default:
      return assertNever(made);
  }
  const place = made.value;
  const identity = ownIdentity(deps.store);
  const owner = {
    controllerId: identity.controllerId,
    controllerName: identity.controllerName,
    changedAt: deps.clock.now(),
  };
  const written = await writeOwnership(place, owner, "absent");
  switch (written.kind) {
    case "success":
      return success(true);
    case "failure":
    case "unknown":
      break;
    default:
      return assertNever(written);
  }
  const read = await readOwnership(place);
  switch (read.kind) {
    case "success":
      if (!read.value.found) {
        return unknown("no_answer", "The ownership record is absent after the write.");
      }
      if (read.value.item.controllerId === identity.controllerId) {
        return success(true);
      }
      return failure("other_owner", read.value.item.controllerName);
    case "failure":
      return unknown("no_answer", read.message, read.externalText);
    case "unknown":
      return unknown(read.cause, read.message, read.externalText);
    default:
      return assertNever(read);
  }
}
