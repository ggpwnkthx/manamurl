import { assertNever } from "../../shared/bug";
import type { HelloAnswer } from "../../shared/link/schemas";
import type { MainEnd } from "../../shared/records/lifecycle-data";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { readMain } from "./read-before-start";
import type { LifecycleDeps } from "./start";
import { changeState } from "./transitions";

export type ReconcileAction = { kind: "none" } | { kind: "main_ended"; end: MainEnd };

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
  if (record.state !== "running" || seen.main === "running") {
    return { kind: "none" };
  }
  const end = seen.main === "absent" ? { ...seen.end, exitCode: null } : seen.end;
  return { kind: "main_ended", end };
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

export async function reconcileWorkspace(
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
      case "main_ended":
        await applyMainEnded(deps, workspaceId, action.end);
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
      await reconcileWorkspace(deps, record.id, seen);
    }),
  );
}
