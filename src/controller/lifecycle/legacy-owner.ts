import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { ensureVolume } from "../containers/volumes";
import { workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import { ownIdentity } from "../store/controller-identity";
import { readOwnership, writeOwnership } from "../store/ownership-record";
import { ownershipLost } from "./lost-ownership";
import { ownerPlace } from "./owner-place";
import type { LifecycleDeps } from "./start";

export async function claimLegacyWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<{ claimed: boolean }>> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${workspaceId}.`);
  }
  const record = stored.item;
  // STO-40
  if (
    record.lifecycle?.made !== true ||
    record.lifecycle?.adopted !== false ||
    record.agentStartMark === "none" ||
    record.lifecycle?.images === undefined
  ) {
    return success({ claimed: false });
  }
  const placeResult = ownerPlace(deps, workspaceId);
  switch (placeResult.kind) {
    case "failure":
      return failure(placeResult.reason, placeResult.message, placeResult.externalText);
    case "unknown":
      return unknown(placeResult.cause, placeResult.message, placeResult.externalText);
    case "success":
      break;
    default:
      return assertNever(placeResult);
  }
  const place = placeResult.value;
  const read = await readOwnership(place);
  switch (read.kind) {
    case "failure":
      return failure(read.reason, read.message, read.externalText);
    case "unknown":
      return unknown(read.cause, read.message, read.externalText);
    case "success":
      break;
    default:
      return assertNever(read);
  }
  if (read.value.found) {
    return success({ claimed: false });
  }
  const names = workspaceNames(workspaceId);
  const ensured = await ensureVolume(
    place.engine,
    names.ownerVolume,
    workspaceLabels({ workspaceId, projectId: record.projectId }),
  );
  switch (ensured.kind) {
    case "success":
      break;
    case "failure":
      return failure(ensured.reason, ensured.message, ensured.externalText);
    case "unknown":
      return unknown(ensured.cause, ensured.message, ensured.externalText);
    default:
      return assertNever(ensured);
  }
  const written = await writeOwnership(
    place,
    { ...ownIdentity(deps.store), changedAt: deps.clock.now() },
    "absent",
  );
  switch (written.kind) {
    case "success":
      return success({ claimed: true });
    case "failure": {
      const again = await readOwnership(place);
      switch (again.kind) {
        case "success":
          if (again.value.found) {
            await ownershipLost(deps, workspaceId, {
              controllerId: again.value.item.controllerId,
              controllerName: again.value.item.controllerName,
            });
          }
          return success({ claimed: false });
        case "failure":
          return failure(again.reason, again.message, again.externalText);
        case "unknown":
          return unknown(again.cause, again.message, again.externalText);
        default:
          return assertNever(again);
      }
    }
    case "unknown":
      return unknown(written.cause, written.message, written.externalText);
    default:
      return assertNever(written);
  }
}
