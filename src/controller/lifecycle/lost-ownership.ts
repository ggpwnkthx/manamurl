import { makeError } from "../../shared/errors/error-message";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import { lifecycleOf } from "../../shared/records/lifecycle-data";
import { workspaceKind } from "../../shared/records/projects";
import { newRequestId } from "../diagnostics/request-errors";
import { ownIdentity } from "../store/controller-identity";
import type { LifecycleDeps } from "./start";
import { updateWorkspace } from "./transitions";

const OWNER_NAME_LIMIT = 64;

function cleanOwnerName(name: string): string {
  return stripControlCharacters(outsideText(name, "service")).slice(0, OWNER_NAME_LIMIT);
}

export async function ownershipLost(
  deps: LifecycleDeps,
  workspaceId: string,
  owner: { controllerId: string; controllerName: string } | null,
): Promise<void> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return;
  }
  if (stored.item.lifecycle?.adopted === true) {
    return;
  }
  if (owner === null) {
    return;
  }
  const identity = ownIdentity(deps.store);
  if (owner.controllerId === identity.controllerId) {
    return;
  }
  const changed = await updateWorkspace(deps.store, workspaceId, (old) => ({
    ...old,
    lifecycle: {
      ...lifecycleOf(old.lifecycle === undefined ? {} : { lifecycle: old.lifecycle }),
      adopted: true,
    },
  }));
  if (changed.kind !== "success") {
    return;
  }
  deps.links.close(workspaceId);
  deps.problems.raise(
    `ownership:${workspaceId}`,
    makeError({
      code: "not-owner",
      outcome: "failure",
      what: `The controller ${cleanOwnerName(owner.controllerName)} took over the workspace ${stored.item.name}.`,
      cause: { known: true, text: "A person gave this command there." },
      next: "Take over the workspace again, or remove it from the list of your work.",
      request: newRequestId(deps.ids),
    }),
  );
}
