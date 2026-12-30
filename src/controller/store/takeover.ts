import { createHash } from "node:crypto";
import { assertNever, Bug } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { OwnershipRecord } from "../../shared/ownership";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { firstContact } from "../lifecycle/after-takeover";
import { ownerPlace } from "../lifecycle/owner-place";
import { readMain } from "../lifecycle/read-before-start";
import type { LifecycleDeps } from "../lifecycle/start";
import { updateWorkspace } from "../lifecycle/transitions";
import { ownIdentity } from "./controller-identity";
import { type OwnerPlace, readOwnership, writeOwnership } from "./ownership-record";
import { recoverRecords } from "./recovery";
import { runOperation } from "./run-operation";

export type TakeoverCommand = {
  operationId: string;
  workspaceId: string;
  by: "person";
  expected: { controllerId: string; revision: number } | "absent";
};

export type TakeoverPlan = {
  workspaceId: string;
  owner: { controllerId: string; controllerName: string } | null;
  expected: TakeoverCommand["expected"];
  ownerConnected: Outcome<boolean>;
  effect: string;
};

type TakeoverReason = "owner_changed" | "not_adopted" | "no_workspace";

type TakeoverOutcome = Outcome<{ earlierOwner: string | null }, TakeoverReason>;

function commandHash(command: TakeoverCommand): string {
  return createHash("sha256").update(JSON.stringify(command)).digest("hex");
}

async function clearAdopted(deps: LifecycleDeps, workspaceId: string): Promise<void> {
  await updateWorkspace(deps.store, workspaceId, (old) => {
    const lifecycle = old.lifecycle;
    if (lifecycle === undefined) {
      throw new Bug(`The workspace ${workspaceId} has no lifecycle data.`);
    }
    const next: Omit<WorkspaceRecord, "state"> = {
      ...old,
      lifecycle: { ...lifecycle, adopted: false },
    };
    delete next.supervisorInstance;
    return next;
  });
}

async function finishTakeover(
  deps: LifecycleDeps,
  workspaceId: string,
  earlierOwner: string | null,
): Promise<TakeoverOutcome> {
  await recoverRecords(deps, workspaceId);
  const connected = await deps.links.connect(workspaceId);
  switch (connected.kind) {
    case "success": {
      const hello = connected.value;
      const name = typeof hello.name === "string" ? hello.name : undefined;
      await firstContact(deps, workspaceId, hello, name);
      break;
    }
    case "failure":
    case "unknown":
      await clearAdopted(deps, workspaceId);
      break;
    default:
      return assertNever(connected);
  }
  return success({ earlierOwner });
}

async function performTakeover(
  deps: LifecycleDeps,
  command: TakeoverCommand,
): Promise<TakeoverOutcome> {
  const stored = deps.store.get(workspaceKind, [command.workspaceId]);
  if (!stored.found) {
    return failure("no_workspace", `There is no workspace ${command.workspaceId}.`);
  }
  if (stored.item.lifecycle?.adopted !== true) {
    return failure("not_adopted", `The workspace ${command.workspaceId} is not adopted.`);
  }

  const placeResult = ownerPlace(deps, command.workspaceId);
  switch (placeResult.kind) {
    case "failure":
      return unknown("no_answer", placeResult.message, placeResult.externalText);
    case "unknown":
      return unknown(placeResult.cause, placeResult.message, placeResult.externalText);
    case "success":
      break;
    default:
      return assertNever(placeResult);
  }
  const place = placeResult.value;
  const identity = ownIdentity(deps.store);

  const read = await readOwnership(place);
  let present: OwnershipRecord | null;
  switch (read.kind) {
    case "failure":
      return unknown("no_answer", read.message, read.externalText);
    case "unknown":
      return unknown(read.cause, read.message, read.externalText);
    case "success":
      if (read.value.found) {
        present = read.value.item;
        if (
          command.expected === "absent" ||
          command.expected.controllerId !== present.controllerId ||
          command.expected.revision !== present.revision
        ) {
          return failure("owner_changed", present.controllerName);
        }
      } else {
        present = null;
        if (command.expected !== "absent") {
          return failure("owner_changed", "The ownership record is absent.");
        }
      }
      break;
    default:
      return assertNever(read);
  }

  const expected = command.expected === "absent" ? "absent" : command.expected.revision;
  const written = await writeOwnership(
    place,
    {
      controllerId: identity.controllerId,
      controllerName: identity.controllerName,
      changedAt: deps.clock.now(),
    },
    expected,
  );
  switch (written.kind) {
    case "success":
      return await finishTakeover(deps, command.workspaceId, present?.controllerName ?? null);
    case "failure":
      return failure("owner_changed", present?.controllerName ?? "The ownership record changed.");
    case "unknown": {
      const after = await readOwnership(place);
      switch (after.kind) {
        case "failure":
          return unknown("no_answer", after.message, after.externalText);
        case "unknown":
          return unknown(after.cause, after.message, after.externalText);
        case "success":
          if (!after.value.found) {
            return unknown(written.cause, written.message, written.externalText);
          }
          if (after.value.item.controllerId !== identity.controllerId) {
            return failure("owner_changed", after.value.item.controllerName);
          }
          if (
            after.value.item.revision >
            (command.expected === "absent" ? 0 : command.expected.revision)
          ) {
            return await finishTakeover(deps, command.workspaceId, present?.controllerName ?? null);
          }
          return unknown(written.cause, written.message, written.externalText);
        default:
          return assertNever(after);
      }
    }
    default:
      return assertNever(written);
  }
}

function planEffect(
  workspaceName: string,
  owner: { controllerId: string; controllerName: string } | null,
  ownerConnected: Outcome<boolean>,
): string {
  if (owner === null) {
    return `The workspace ${workspaceName} has no owner.`;
  }
  const head = `The controller ${owner.controllerName} loses the workspace ${workspaceName}.`;
  switch (ownerConnected.kind) {
    case "success":
      return ownerConnected.value
        ? `${head} This controller has a link to it now.`
        : `${head} This controller has no link to it now.`;
    case "unknown":
      return `${head} It is not known if this controller has a link.`;
    case "failure":
      return `${head} This controller has no link to it now.`;
    default:
      return assertNever(ownerConnected);
  }
}

export async function planTakeover(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<TakeoverPlan, string>> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${workspaceId}.`);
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
  const place: OwnerPlace = placeResult.value;

  const read = await readOwnership(place);
  let owner: { controllerId: string; controllerName: string } | null;
  let expected: TakeoverCommand["expected"];
  switch (read.kind) {
    case "failure":
      return unknown("no_answer", read.message, read.externalText);
    case "unknown":
      return unknown(read.cause, read.message, read.externalText);
    case "success":
      if (read.value.found) {
        const record = read.value.item;
        owner = {
          controllerId: record.controllerId,
          controllerName: record.controllerName,
        };
        expected = {
          controllerId: record.controllerId,
          revision: record.revision,
        };
      } else {
        owner = null;
        expected = "absent";
      }
      break;
    default:
      return assertNever(read);
  }

  const main = await readMain(place.engine, workspaceId);
  let ownerConnected: Outcome<boolean>;
  switch (main.kind) {
    case "failure":
      ownerConnected = unknown("no_answer", main.message, main.externalText);
      break;
    case "unknown":
      ownerConnected = unknown(main.cause, main.message, main.externalText);
      break;
    case "success":
      if (main.value.state !== "running") {
        ownerConnected = success(false);
      } else {
        const connected = await deps.links.connect(workspaceId);
        deps.links.close(workspaceId);
        switch (connected.kind) {
          case "success":
            ownerConnected = success(false);
            break;
          case "failure": {
            const refusal = deps.links.refusal(workspaceId);
            ownerConnected = refusal.found
              ? success(refusal.item.ownerConnected)
              : unknown("no_answer", connected.message);
            break;
          }
          case "unknown":
            ownerConnected = unknown(connected.cause, connected.message, connected.externalText);
            break;
          default:
            return assertNever(connected);
        }
      }
      break;
    default:
      return assertNever(main);
  }

  return success({
    workspaceId,
    owner,
    expected,
    ownerConnected,
    effect: planEffect(stored.item.name, owner, ownerConnected),
  });
}

export function takeOver(
  deps: LifecycleDeps,
  command: TakeoverCommand,
): Promise<Outcome<{ earlierOwner: string | null }, TakeoverReason>> {
  return deps.locks.run(command.workspaceId, "takeover", async () => {
    const result = await runOperation<{ earlierOwner: string | null }>(
      deps.store,
      deps.clock,
      {
        id: command.operationId,
        method: "workspace.takeover",
        object: command.workspaceId,
        paramsHash: commandHash(command),
      },
      async () => await performTakeover(deps, command),
    );
    switch (result.kind) {
      case "success":
        return success(result.value);
      case "unknown":
        return unknown(result.cause, result.message, result.externalText);
      case "failure":
        switch (result.reason) {
          case "owner_changed":
          case "not_adopted":
          case "no_workspace":
            return failure(result.reason, result.message, result.externalText);
          default:
            return unknown("no_answer", result.message, result.externalText);
        }
      default:
        return assertNever(result);
    }
  });
}
