import { assertNever } from "../../shared/bug";
import type { MainEnd } from "../../shared/records/lifecycle-data";
import { workspaceKind } from "../../shared/records/projects";
import type { ReconcileHost } from "../hosts/host-check";
import { continueInterruptedStarts } from "./interrupted-start";
import { readMain } from "./read-before-start";
import { planReconciliation, reconcileHost, type SeenWorkspace } from "./reconcile";
import { checkWorkspaceRoutes } from "./route-check";
import type { LifecycleDeps } from "./start";
import { changeState } from "./transitions";

const ABSENT_END: MainEnd = {
  exitCode: null,
  outOfMemory: false,
  endedAt: 0,
};

function seenFromMain(
  main: { state: "running" | "stopped" | "absent"; end?: MainEnd },
  seen: SeenWorkspace,
): SeenWorkspace {
  return {
    main: main.state,
    end: main.state === "absent" ? ABSENT_END : (main.end ?? ABSENT_END),
    othersRun: seen.othersRun,
    hello: seen.hello,
  };
}

async function lockAndReconcile(
  deps: LifecycleDeps,
  workspaceId: string,
  seen: SeenWorkspace,
): Promise<void> {
  await deps.locks.run(workspaceId, "reconcile", async () => {
    const stored = deps.store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      return;
    }
    const hostResult = deps.hostOf(stored.item.hostId);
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
    const nextSeen = seenFromMain(main.value, seen);
    const action = planReconciliation(stored.item, nextSeen);
    switch (action.kind) {
      case "none":
        return;
      case "main_ended": {
        const changed = await changeState(deps, workspaceId, "T8", {
          lifecycle: { mainEnd: action.end },
        });
        switch (changed.kind) {
          case "success":
          case "failure":
          case "unknown":
            break;
          default:
            return assertNever(changed);
        }
        deps.links.close(workspaceId);
        return;
      }
      default:
        return assertNever(action);
    }
  });
}

async function reconcileEndedWorkspace(deps: LifecycleDeps, workspaceId: string): Promise<void> {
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
  const seen: SeenWorkspace = {
    main: main.value.state,
    end: main.value.state === "absent" ? ABSENT_END : (main.value.end ?? ABSENT_END),
    othersRun: false,
    hello: null,
  };
  if (planReconciliation(record, seen).kind === "none") {
    return;
  }
  await lockAndReconcile(deps, workspaceId, seen);
}

export function connectLifecycle(deps: LifecycleDeps): {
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
    track(reconcileEndedWorkspace(deps, workspaceId));
  });

  const reconcile: ReconcileHost = (hostId, containers) => {
    if (stopped) {
      return Promise.resolve();
    }
    track(
      (async () => {
        await reconcileHost(deps, hostId, containers);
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
