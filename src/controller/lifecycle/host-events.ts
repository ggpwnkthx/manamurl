import { assertNever } from "../../shared/bug";
import { failure } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import type { ReconcileHost } from "../hosts/host-check";
import { continueInterruptedStarts } from "./interrupted-start";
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

const defaultContinueRemoval: ContinueRemoval = async () =>
  failure("not_available", "The removal comes in a later version.");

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

  const reconcile: ReconcileHost = (hostId, containers) => {
    if (stopped) {
      return Promise.resolve();
    }
    track(
      (async () => {
        await reconcileHost(deps, hostId, containers, continueRemoval);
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
  }

  return { reconcile, settled, stop };
}
