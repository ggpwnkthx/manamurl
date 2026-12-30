import { assertNever, Bug } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { controllerFiles } from "../data-model/controller-files";
import { workspaceNames } from "../data-model/object-names";
import type { LifecycleDeps } from "../lifecycle/start";
import { enginePush } from "./engine-push";
import { updateRepositoryVolume } from "./repository-volume";
import { readRef } from "./workspace-refs";

export type SyncAnswer = {
  reference: string;
  commit: string;
  missing: Outcome<number>;
  refreshed: { ok: true } | { ok: false; cause: string; ageMs: number | "not_known" };
};

async function runSyncWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<SyncAnswer, string>> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${workspaceId}.`);
  }
  const workspace = stored.item;
  const storedProject = deps.projects.get(workspace.projectId);
  if (!storedProject.found) {
    return failure("not_found", `There is no project ${workspace.projectId}.`);
  }
  const project = storedProject.item;
  const mainBranchSetting = project.settings.mainBranch;
  const mainBranch = typeof mainBranchSetting === "string" ? mainBranchSetting : "";

  const refreshResult = await deps.refresher.refresh(workspace.projectId);
  let refreshed: SyncAnswer["refreshed"];
  switch (refreshResult.kind) {
    case "success":
      refreshed = { ok: true };
      break;
    case "failure":
    case "unknown":
      refreshed = {
        ok: false,
        cause: refreshResult.message,
        ageMs:
          project.refreshedAt === undefined ? "not_known" : deps.clock.now() - project.refreshedAt,
      };
      break;
    default:
      return assertNever(refreshResult);
  }

  const hostResult = deps.hostOf(workspace.hostId);
  switch (hostResult.kind) {
    case "success":
      break;
    case "failure":
      return failure(hostResult.reason, hostResult.message, hostResult.externalText);
    case "unknown":
      return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
    default:
      return assertNever(hostResult);
  }
  const host = hostResult.value;

  const images = workspace.lifecycle?.images;
  if (images === undefined) {
    throw new Bug(`The workspace ${workspaceId} has no images.`);
  }
  const updated = await updateRepositoryVolume(deps, {
    projectId: workspace.projectId,
    host,
    helperImage: images.helper,
  });
  switch (updated.kind) {
    case "success":
      break;
    case "failure":
      return failure(updated.reason, updated.message, updated.externalText);
    case "unknown":
      return unknown(updated.cause, updated.message, updated.externalText);
    default:
      return assertNever(updated);
  }

  const mirror = controllerFiles(deps.dirs).mirror(workspace.projectId);
  const mainName = workspaceNames(workspaceId).main;
  const pushed = await enginePush(host.access, {
    mirror,
    container: mainName,
    directory: "/workspace",
    references: [`+refs/heads/${mainBranch}:refs/remotes/origin/${mainBranch}`],
    prune: false,
  });
  switch (pushed.kind) {
    case "success":
      break;
    case "failure":
      return failure(pushed.reason, pushed.message, pushed.externalText);
    case "unknown":
      return unknown(pushed.cause, pushed.message, pushed.externalText);
    default:
      return assertNever(pushed);
  }

  const mainRef = await readRef(deps.clock, mirror, `refs/heads/${mainBranch}`);
  let commit: string;
  switch (mainRef.kind) {
    case "success":
      if (!mainRef.value.found) {
        return unknown("no_answer", "The main branch is not in the mirror.");
      }
      commit = mainRef.value.item;
      break;
    case "failure":
      return failure(mainRef.reason, mainRef.message, mainRef.externalText);
    case "unknown":
      return unknown(mainRef.cause, mainRef.message, mainRef.externalText);
    default:
      return assertNever(mainRef);
  }

  const reference = `refs/remotes/origin/${mainBranch}`;
  const counted = await host.engine.run([
    "exec",
    mainName,
    "git",
    "-C",
    "/workspace",
    "rev-list",
    "--count",
    `HEAD..${reference}`,
  ]);
  let missing: Outcome<number>;
  switch (counted.kind) {
    case "success": {
      if (counted.value.exitCode !== 0) {
        missing = unknown("no_answer", "The number of missing commits is not known.");
        break;
      }
      const text = counted.value.stdout.trim();
      if (!/^[0-9]+$/.test(text)) {
        missing = unknown("bad_answer", "The number of missing commits is not known.");
        break;
      }
      const value = Number(text);
      if (!Number.isSafeInteger(value)) {
        missing = unknown("bad_answer", "The number of missing commits is not known.");
        break;
      }
      missing = success(value);
      break;
    }
    case "failure":
    case "unknown":
      missing = unknown("no_answer", "The number of missing commits is not known.");
      break;
    default:
      return assertNever(counted);
  }

  return success({ reference, commit, missing, refreshed });
}

const pendingSyncs = new WeakMap<
  LifecycleDeps,
  Map<string, Promise<Outcome<SyncAnswer, string>>>
>();

export function syncWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<SyncAnswer, string>> {
  let byWorkspace = pendingSyncs.get(deps);
  if (byWorkspace === undefined) {
    byWorkspace = new Map();
    pendingSyncs.set(deps, byWorkspace);
  }
  const existing = byWorkspace.get(workspaceId);
  if (existing !== undefined) {
    return existing;
  }
  const running = deps.locks.run(
    workspaceId,
    "sync",
    async () => await runSyncWorkspace(deps, workspaceId),
  );
  byWorkspace.set(workspaceId, running);
  const clear = (): void => {
    if (byWorkspace.get(workspaceId) === running) {
      byWorkspace.delete(workspaceId);
    }
    if (byWorkspace.size === 0 && pendingSyncs.get(deps) === byWorkspace) {
      pendingSyncs.delete(deps);
    }
  };
  void running.then(clear, clear);
  return running;
}
