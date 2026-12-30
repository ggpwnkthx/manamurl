import { assertNever } from "../../shared/bug";
import type { HelloAnswer } from "../../shared/link/schemas";
import type { Outcome } from "../../shared/outcome";
import type { MainEnd } from "../../shared/records/lifecycle-data";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { closeLink } from "./close-link";
import { continueStopping } from "./failed-start";
import { readMain } from "./read-before-start";
import type { LifecycleDeps, LifecycleHost } from "./start";
import { stopContainers } from "./stop-containers";
import { changeState } from "./transitions";

export type ReconcileAction =
  | {
      kind:
        | "none"
        | "continue_stopping"
        | "stop_after_error"
        | "stop_archived"
        | "continue_removal";
    }
  | { kind: "main_ended"; end: MainEnd };

export type ContinueRemoval = (
  deps: LifecycleDeps,
  workspaceId: string,
) => Promise<Outcome<true, string>>;

export type SeenWorkspace = {
  main: "running" | "stopped" | "absent";
  end: MainEnd;
  othersRun: boolean;
  hello: HelloAnswer | null;
};

const ABSENT_END: MainEnd = {
  exitCode: null,
  outOfMemory: false,
  endedAt: 0,
};

export function planReconciliation(record: WorkspaceRecord, seen: SeenWorkspace): ReconcileAction {
  const runs = seen.main === "running" || seen.othersRun;
  if (record.archived && (record.state === "running" || record.state === "stopped") && runs) {
    return { kind: "stop_archived" };
  }
  switch (record.state) {
    case "stopping":
      return { kind: "continue_stopping" };
    case "error":
      return runs ? { kind: "stop_after_error" } : { kind: "none" };
    case "removing":
      return { kind: "continue_removal" };
    case "running": {
      if (seen.main === "running") {
        return { kind: "none" };
      }
      const end = seen.main === "absent" ? { ...seen.end, exitCode: null } : seen.end;
      return { kind: "main_ended", end };
    }
    case "stopped":
    case "creating":
      return { kind: "none" };
    default:
      return assertNever(record.state);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function endFromRaw(raw: unknown): MainEnd | undefined {
  if (!isRecord(raw)) {
    return undefined;
  }
  const state = raw.State;
  if (!isRecord(state) || typeof state.Running !== "boolean") {
    return undefined;
  }
  let exitCode: number | null;
  if (state.ExitCode === undefined) {
    exitCode = null;
  } else if (typeof state.ExitCode === "number" && Number.isInteger(state.ExitCode)) {
    exitCode = state.ExitCode;
  } else {
    return undefined;
  }
  if (typeof state.OOMKilled !== "boolean") {
    return undefined;
  }
  let endedAt = 0;
  const finishedAt = state.FinishedAt;
  if (finishedAt !== undefined && finishedAt !== "") {
    if (typeof finishedAt !== "string") {
      return undefined;
    }
    const parsed = Date.parse(finishedAt);
    if (Number.isNaN(parsed)) {
      return undefined;
    }
    endedAt = Math.max(parsed, 0);
  }
  return { exitCode, outOfMemory: state.OOMKilled, endedAt };
}

function seenFromContainers(
  deps: LifecycleDeps,
  workspaceId: string,
  containers: readonly ContainerData[],
): SeenWorkspace | undefined {
  const names = workspaceNames(workspaceId);
  const main = containers.find((container) => container.name === names.main);
  const othersRun = containers.some(
    (container) => container.name !== names.main && container.running,
  );
  let hello: HelloAnswer | null = null;
  const link = deps.links.get(workspaceId);
  if (link.found) {
    const status = link.item.status();
    if (status.state === "open") {
      hello = status.hello ?? null;
    }
  }
  if (main === undefined) {
    return { main: "absent", end: ABSENT_END, othersRun, hello };
  }
  const end = endFromRaw(main.raw);
  if (end === undefined) {
    return undefined;
  }
  return {
    main: main.running ? "running" : "stopped",
    end,
    othersRun,
    hello,
  };
}

export function seenFromMain(
  main: { state: "running" | "stopped" | "absent"; end?: MainEnd },
  seen: Pick<SeenWorkspace, "othersRun" | "hello">,
): SeenWorkspace {
  return {
    main: main.state,
    end: main.state === "absent" ? ABSENT_END : (main.end ?? ABSENT_END),
    othersRun: seen.othersRun,
    hello: seen.hello,
  };
}

async function applyMainEnded(
  deps: LifecycleDeps,
  workspaceId: string,
  end: MainEnd,
): Promise<void> {
  const changed = await changeState(deps, workspaceId, "T8", { lifecycle: { mainEnd: end } });
  switch (changed.kind) {
    case "success":
    case "failure":
    case "unknown":
      break;
    default:
      return assertNever(changed);
  }
  deps.links.close(workspaceId);
}

async function continueStoppingAction(deps: LifecycleDeps, workspaceId: string): Promise<void> {
  await closeLink(deps, workspaceId);
  await continueStopping(deps, workspaceId);
}

async function stopAfterError(deps: LifecycleDeps, workspaceId: string): Promise<void> {
  const changed = await changeState(deps, workspaceId, "T13", {
    lifecycle: { stopCause: "failed_start" },
  });
  if (changed.kind !== "success") {
    return;
  }
  await continueStoppingAction(deps, workspaceId);
}

async function stopArchived(
  deps: LifecycleDeps,
  workspaceId: string,
  engine: LifecycleHost["engine"],
  state: "running" | "stopped",
): Promise<void> {
  if (state === "running") {
    await changeState(deps, workspaceId, "T7", {
      lifecycle: { stopCause: "stop_command" },
    });
  }
  await closeLink(deps, workspaceId);
  const stopped = await stopContainers(engine, workspaceId);
  if (state === "running" && stopped.kind === "success") {
    await changeState(deps, workspaceId, "T9");
  }
}

export async function reconcileWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
  seen: SeenWorkspace,
  continueRemoval: ContinueRemoval,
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
      case "main_ended":
        await applyMainEnded(deps, workspaceId, action.end);
        return;
      case "continue_stopping":
        await continueStoppingAction(deps, workspaceId);
        return;
      case "stop_after_error":
        await stopAfterError(deps, workspaceId);
        return;
      case "stop_archived":
        if (stored.item.state === "running" || stored.item.state === "stopped") {
          await stopArchived(deps, workspaceId, hostResult.value.engine, stored.item.state);
        }
        return;
      case "continue_removal":
        await continueRemoval(deps, workspaceId);
        return;
      default:
        return assertNever(action);
    }
  });
}

function groupByWorkspace(containers: readonly ContainerData[]): Map<string, ContainerData[]> {
  const groups = new Map<string, ContainerData[]>();
  for (const container of containers) {
    const workspaceId = container.labels["manamurl.workspace"];
    if (workspaceId === undefined) {
      continue;
    }
    const group = groups.get(workspaceId);
    if (group === undefined) {
      groups.set(workspaceId, [container]);
    } else {
      group.push(container);
    }
  }
  return groups;
}

export async function reconcileHost(
  deps: LifecycleDeps,
  hostId: string,
  containers: readonly ContainerData[],
  continueRemoval: ContinueRemoval,
): Promise<void> {
  const groups = groupByWorkspace(containers);
  const records = deps.store
    .list(workspaceKind)
    .map((stored) => stored.value)
    .filter((record) => record.hostId === hostId && !deps.locks.busy(record.id).found);
  await Promise.all(
    records.map(async (record) => {
      const seen = seenFromContainers(deps, record.id, groups.get(record.id) ?? []);
      if (seen === undefined) {
        return;
      }
      if (planReconciliation(record, seen).kind === "none") {
        return;
      }
      await reconcileWorkspace(deps, record.id, seen, continueRemoval);
    }),
  );
}
