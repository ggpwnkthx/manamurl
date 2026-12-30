import { assertNever } from "../../shared/bug";
import { makeError } from "../../shared/errors/error-message";
import { failure, success } from "../../shared/outcome";
import { gateReplacement } from "../../shared/records/gate-replacement";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { createAudit } from "../containers/audit";
import { auditRecorder } from "../containers/audit-record";
import { linkKernelReport } from "../containers/kernel-report";
import { workspaceNames } from "../data-model/object-names";
import { newRequestId } from "../diagnostics/request-errors";
import type { ContainerData } from "../engine-results/container-list";
import type { ReconcileHost } from "../hosts/host-check";
import type { ReplacementDeps } from "../network-access/gate-replacement";
import { resumeReplacement } from "../network-access/resume-replacement";
import { adoptWorkspaces } from "./adoption";
import { isControlled } from "./control";
import { continueInterruptedStarts } from "./interrupted-start";
import { claimLegacyWorkspace } from "./legacy-owner";
import { ownershipLost } from "./lost-ownership";
import { readMain } from "./read-before-start";
import {
  type ContinueRemoval,
  planReconciliation,
  reconcileHost,
  reconcileWorkspace,
  seenFromMain,
} from "./reconcile";
import { checkWorkspaceRoutes } from "./route-check";
import type { LifecycleDeps } from "./start";
import { ownerReadingsOf } from "./workspace-view";

const defaultContinueRemoval: ContinueRemoval = async () =>
  failure("not_available", "The removal comes in a later version.");

type ClaimTracker = { claimedHosts: Set<string> };

const claimTrackers = new WeakMap<LifecycleDeps, ClaimTracker>();

async function reconcileEndedWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
  continueRemoval: ContinueRemoval,
): Promise<void> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return;
  }
  const record = stored.item;
  const hostResult = deps.hostOf(record.hostId);
  if (hostResult.kind !== "success") {
    if (hostResult.kind === "failure" || hostResult.kind === "unknown") {
      return;
    }
    return assertNever(hostResult);
  }
  const main = await readMain(hostResult.value.engine, workspaceId);
  if (main.kind !== "success") {
    if (main.kind === "failure" || main.kind === "unknown") {
      return;
    }
    return assertNever(main);
  }
  const seen = seenFromMain(main.value, { othersRun: false, hello: null });
  if (planReconciliation(record, seen).kind === "none") {
    return;
  }
  await reconcileWorkspace(deps, workspaceId, seen, continueRemoval);
}

function logReplacementFailure(deps: LifecycleDeps, workspaceId: string, cause: string): void {
  deps.logger.log({
    level: "warn",
    event: "host.gate_replacement_failed",
    message: "The gate replacement of a workspace could not continue.",
    workspace: workspaceId,
    code: "gate-replacement-failed",
    cause,
  });
}

export async function onHostOnline(deps: LifecycleDeps, hostId: string): Promise<void> {
  claimTrackers.get(deps)?.claimedHosts.delete(hostId);
  await Promise.all(
    deps.store.list(gateReplacement).map(async (stored) => {
      const workspaceId = stored.value.workspaceId;
      const workspace = deps.store.get(workspaceKind, [workspaceId]);
      if (!workspace.found || workspace.item.hostId !== hostId) {
        return;
      }
      try {
        const result = await deps.locks.run(workspaceId, "host_online", async () => {
          const current = deps.store.get(workspaceKind, [workspaceId]);
          if (!current.found || current.item.hostId !== hostId) {
            return success(true);
          }
          const hostResult = deps.hostOf(hostId);
          switch (hostResult.kind) {
            case "failure":
            case "unknown":
              return success(true);
            case "success":
              break;
            default:
              return assertNever(hostResult);
          }
          const host = hostResult.value;
          const link = deps.links.get(workspaceId);
          const replacementDeps: ReplacementDeps = {
            engine: host.engine,
            clock: deps.clock,
            audit: createAudit({
              engine: host.engine,
              kernelReport: link.found
                ? linkKernelReport(link.item)
                : async () => failure("refused", `There is no link for workspace ${workspaceId}.`),
              clock: deps.clock,
              record: auditRecorder(deps.store, workspaceId),
              requireWorkspace: false,
            }),
            notify: async (notice) => {
              deps.problems.raise(
                `gate-replacement:${notice.workspaceId}`,
                makeError({
                  code: "internal-error",
                  outcome: "failure",
                  what: `The gate replacement of workspace ${notice.workspaceId} could not finish.`,
                  cause: { known: true, text: notice.cause },
                  next: "Start the workspace again.",
                  request: newRequestId(deps.ids),
                }),
              );
              return success(true);
            },
          };
          return await resumeReplacement(deps.store, replacementDeps, workspaceId);
        });
        if (result.kind !== "success") {
          logReplacementFailure(deps, workspaceId, result.message);
        }
      } catch (error) {
        const cause = error instanceof Error ? error.message : String(error);
        logReplacementFailure(deps, workspaceId, cause);
      }
    }),
  );
}

export function shouldConnect(view: {
  record: WorkspaceRecord;
  mainRuns: boolean;
  controlled: boolean;
}): boolean {
  return (
    view.controlled && !view.record.archived && view.record.state === "running" && view.mainRuns
  );
}

export function connectLifecycle(
  deps: LifecycleDeps,
  continueRemoval: ContinueRemoval = defaultContinueRemoval,
): {
  reconcile: ReconcileHost;
  settled(): Promise<void>;
  stop(): void;
} {
  let stopped = false;
  const running = new Set<Promise<void>>();
  const track = (work: Promise<void>): void => {
    running.add(work);
    void work.then(
      () => {
        running.delete(work);
      },
      () => {
        running.delete(work);
      },
    );
  };
  const removeEndListener = deps.links.onEnd((workspaceId) => {
    if (stopped) {
      return;
    }
    track(reconcileEndedWorkspace(deps, workspaceId, continueRemoval));
  });
  const removeRefusalListener = deps.links.onRefusal((workspaceId, owner) => {
    if (stopped) {
      return;
    }
    track(ownershipLost(deps, workspaceId, owner));
  });

  const linkCandidates = async (
    hostId: string,
    containers: readonly ContainerData[],
  ): Promise<string[]> => {
    const candidates: string[] = [];
    const records = deps.store
      .list(workspaceKind)
      .map((stored) => stored.value)
      .filter((record) => record.hostId === hostId);
    for (const record of records) {
      if (deps.links.get(record.id).found) {
        continue;
      }
      const control = await isControlled(deps, record.id);
      let controlled = false;
      switch (control.kind) {
        case "success":
          controlled = control.value;
          break;
        case "failure":
        case "unknown":
          controlled = false;
          break;
        default:
          return assertNever(control);
      }
      const names = workspaceNames(record.id);
      const mainRuns = containers.some(
        (container) => container.name === names.main && container.running,
      );
      if (shouldConnect({ record, mainRuns, controlled })) {
        candidates.push(record.id);
      }
    }
    return candidates;
  };

  const openCandidateLinks = async (candidates: readonly string[]): Promise<void> => {
    let next = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const index = next;
        next += 1;
        const workspaceId = candidates[index];
        if (workspaceId === undefined) {
          return;
        }
        await deps.links.connect(workspaceId);
      }
    };
    const workers: Promise<void>[] = [];
    for (let index = 0; index < Math.min(8, candidates.length); index += 1) {
      workers.push(worker());
    }
    await Promise.all(workers);
  };

  const tracker: ClaimTracker = { claimedHosts: new Set() };
  claimTrackers.set(deps, tracker);
  const claimedHosts = tracker.claimedHosts;

  const checkOwnerMount = (record: WorkspaceRecord, containers: readonly ContainerData[]): void => {
    const key = `owner-mount:${record.id}`;
    const main = containers.find((container) => container.name === workspaceNames(record.id).main);
    if (main === undefined) {
      return;
    }
    if (main.mounts.some((mount) => mount.target === "/manamurl/owner")) {
      deps.problems.end(key);
      return;
    }
    if (deps.problems.present().some((problem) => problem.key === key)) {
      return;
    }
    deps.problems.raise(
      key,
      makeError({
        code: "not-owner",
        outcome: "failure",
        what: `The supervisor of workspace ${record.name} cannot see its ownership record.`,
        cause: { known: true, text: "The main container has no mount at /manamurl/owner." },
        next: "Start the workspace again.",
        request: newRequestId(deps.ids),
      }),
    );
  };

  const reconcile: ReconcileHost = (hostId, containers) => {
    if (stopped) {
      return Promise.resolve();
    }
    track(
      (async () => {
        const madeRecords = deps.store
          .list(workspaceKind)
          .map((stored) => stored.value)
          .filter((record) => record.hostId === hostId && record.lifecycle?.made === true);
        const hostResult = deps.hostOf(hostId);
        let online = false;
        switch (hostResult.kind) {
          case "success":
            online = hostResult.value.status().state === "online";
            break;
          case "failure":
          case "unknown":
            break;
          default:
            return assertNever(hostResult);
        }
        if (!online) {
          claimedHosts.delete(hostId);
        } else if (!claimedHosts.has(hostId)) {
          claimedHosts.add(hostId);
          for (const record of madeRecords) {
            await claimLegacyWorkspace(deps, record.id);
          }
        }
        for (const record of madeRecords) {
          checkOwnerMount(record, containers);
        }
        await reconcileHost(deps, hostId, containers, continueRemoval);
        await adoptWorkspaces(deps, hostId, containers);
        const owners = ownerReadingsOf(deps);
        const adopted = deps.store
          .list(workspaceKind)
          .map((stored) => stored.value)
          .filter((record) => record.hostId === hostId && record.lifecycle?.adopted === true);
        for (const record of adopted) {
          await owners.read(deps, record.id);
        }
        const candidates = await linkCandidates(hostId, containers);
        track(openCandidateLinks(candidates));
        await checkWorkspaceRoutes(deps, hostId);
      })(),
    );
    track(continueInterruptedStarts(deps, hostId));
    return Promise.resolve();
  };

  async function settled(): Promise<void> {
    while (running.size > 0) {
      await Promise.allSettled([...running]);
    }
  }

  function stop(): void {
    if (stopped) {
      return;
    }
    stopped = true;
    removeEndListener();
    removeRefusalListener();
  }

  return { reconcile, settled, stop };
}
