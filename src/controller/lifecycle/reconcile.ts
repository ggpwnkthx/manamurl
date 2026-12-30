import { assertNever } from "../../shared/bug";
import { type HelloAnswer, terminalDetailsSchema } from "../../shared/link/schemas";
import { type Outcome, success } from "../../shared/outcome";
import type { MainEnd } from "../../shared/records/lifecycle-data";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { setAgentStartMark } from "./agent-start";
import { closeLink } from "./close-link";
import { runControlled } from "./control";
import { continueStopping } from "./failed-start";
import { AGENT_TERMINAL, readMain } from "./read-before-start";
import { type LifecycleDeps, type LifecycleHost, runSteps } from "./start";
import { stopContainers } from "./stop-containers";
import { changeState } from "./transitions";

export type ReconcileAction =
  | {
      kind:
        | "none"
        | "continue_stopping"
        | "stop_after_error"
        | "stop_archived"
        | "continue_removal"
        | "connect"
        | "continue_agent"
        | "stop_again"
        | "new_instance"
        | "main_runs";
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

function hasRunningAgentTerminal(hello: HelloAnswer | null): boolean {
  const terminals = hello?.terminals;
  if (!Array.isArray(terminals)) {
    return false;
  }
  for (const entry of terminals) {
    const parsed = terminalDetailsSchema.safeParse(entry);
    if (
      parsed.success &&
      parsed.data.terminal === AGENT_TERMINAL &&
      parsed.data.state === "running"
    ) {
      return true;
    }
  }
  return false;
}

export function planReconciliation(record: WorkspaceRecord, seen: SeenWorkspace): ReconcileAction {
  if (record.lifecycle?.adopted === true) {
    if (record.state === "running" && (seen.main === "stopped" || seen.main === "absent")) {
      const end = seen.main === "absent" ? { ...seen.end, exitCode: null } : seen.end;
      return { kind: "main_ended", end };
    }
    if (record.state === "stopped" && seen.main === "running") {
      return { kind: "main_runs" };
    }
    return { kind: "none" };
  }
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
        if (record.snapshotRun === true) {
          return { kind: "none" };
        }
        if (record.supervisorInstance === undefined || seen.hello === null) {
          return { kind: "none" };
        }
        return record.supervisorInstance === seen.hello.instance
          ? { kind: "none" }
          : { kind: "new_instance" };
      }
      const end = seen.main === "absent" ? { ...seen.end, exitCode: null } : seen.end;
      return { kind: "main_ended", end };
    }
    case "stopped": {
      if (seen.main !== "running" || record.snapshotRun === true || seen.hello === null) {
        return { kind: "none" };
      }
      if (hasRunningAgentTerminal(seen.hello)) {
        return { kind: "connect" };
      }
      return record.lifecycle?.mainEnd !== undefined
        ? { kind: "continue_agent" }
        : { kind: "stop_again" };
    }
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

type ReconcilePlan = {
  record: WorkspaceRecord;
  engine: LifecycleHost["engine"];
  nextSeen: SeenWorkspace;
  action: ReconcileAction;
};

async function readReconcilePlan(
  deps: LifecycleDeps,
  workspaceId: string,
  seen: SeenWorkspace,
): Promise<ReconcilePlan | undefined> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return undefined;
  }
  const hostResult = deps.hostOf(stored.item.hostId);
  if (hostResult.kind !== "success") {
    if (hostResult.kind === "failure" || hostResult.kind === "unknown") {
      return undefined;
    }
    return assertNever(hostResult);
  }
  const main = await readMain(hostResult.value.engine, workspaceId);
  if (main.kind !== "success") {
    if (main.kind === "failure" || main.kind === "unknown") {
      return undefined;
    }
    return assertNever(main);
  }
  const nextSeen = seenFromMain(main.value, seen);
  const action = planReconciliation(stored.item, nextSeen);
  return { record: stored.item, engine: hostResult.value.engine, nextSeen, action };
}

async function applyReconcileAction(
  deps: LifecycleDeps,
  workspaceId: string,
  plan: ReconcilePlan,
  continueRemoval: ContinueRemoval,
  signal: AbortSignal,
): Promise<void> {
  const { record, engine, nextSeen, action } = plan;
  switch (action.kind) {
    case "none":
      if (record.state === "stopped") {
        deps.links.close(workspaceId);
      }
      return;
    case "main_ended":
      await applyMainEnded(deps, workspaceId, action.end);
      return;
    case "main_runs": {
      const changed = await changeState(deps, workspaceId, "T17");
      switch (changed.kind) {
        case "success":
        case "failure":
        case "unknown":
          break;
        default:
          return assertNever(changed);
      }
      return;
    }
    case "continue_stopping":
      await continueStoppingAction(deps, workspaceId);
      return;
    case "stop_after_error":
      await stopAfterError(deps, workspaceId);
      return;
    case "stop_archived":
      if (record.state === "running" || record.state === "stopped") {
        await stopArchived(deps, workspaceId, engine, record.state);
      }
      return;
    case "continue_removal":
      await continueRemoval(deps, workspaceId);
      return;
    case "connect": {
      const hello = nextSeen.hello;
      if (hello === null) {
        return;
      }
      const changed = await changeState(deps, workspaceId, "T17", {
        supervisorInstance: hello.instance,
      });
      if (changed.kind !== "success") {
        return;
      }
      await setAgentStartMark(deps, workspaceId, "started");
      return;
    }
    case "continue_agent": {
      const hello = nextSeen.hello;
      if (hello === null) {
        return;
      }
      const changed = await changeState(deps, workspaceId, "T17", {
        supervisorInstance: hello.instance,
      });
      if (changed.kind !== "success") {
        return;
      }
      const creating = await changeState(deps, workspaceId, "T6");
      if (creating.kind !== "success") {
        return;
      }
      await runSteps(deps, workspaceId, {
        kind: "other_start",
        before: { main: "running", agent: "none", hello },
        keep: true,
        signal,
      });
      return;
    }
    case "stop_again":
      await closeLink(deps, workspaceId);
      await stopContainers(engine, workspaceId);
      return;
    case "new_instance": {
      const hello = nextSeen.hello;
      if (hello === null) {
        return;
      }
      const creating = await changeState(deps, workspaceId, "T6");
      if (creating.kind !== "success") {
        return;
      }
      await runSteps(deps, workspaceId, {
        kind: "other_start",
        before: { main: "running", agent: "none", hello },
        keep: true,
        signal,
      });
      return;
    }
    default:
      return assertNever(action);
  }
}

export async function reconcileWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
  seen: SeenWorkspace,
  continueRemoval: ContinueRemoval,
): Promise<void> {
  const initial = await readReconcilePlan(deps, workspaceId, seen);
  if (initial === undefined) {
    return;
  }
  if (initial.action.kind === "main_ended" || initial.action.kind === "main_runs") {
    await deps.locks.run(workspaceId, "reconcile", async () => {
      const plan = await readReconcilePlan(deps, workspaceId, seen);
      if (plan === undefined) {
        return;
      }
      if (plan.action.kind === "main_ended") {
        await applyMainEnded(deps, workspaceId, plan.action.end);
      } else if (plan.action.kind === "main_runs") {
        await applyReconcileAction(
          deps,
          workspaceId,
          plan,
          continueRemoval,
          new AbortController().signal,
        );
      }
    });
    return;
  }
  await runControlled(deps, workspaceId, "reconcile", async (signal) => {
    const plan = await readReconcilePlan(deps, workspaceId, seen);
    if (plan !== undefined) {
      await applyReconcileAction(deps, workspaceId, plan, continueRemoval, signal);
    }
    return success(true);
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
      if (
        record.lifecycle?.adopted !== true &&
        (record.state === "stopped" || record.state === "running") &&
        seen.main === "running" &&
        seen.hello === null
      ) {
        const connected = await deps.links.connect(record.id);
        switch (connected.kind) {
          case "success":
            seen.hello = connected.value;
            break;
          case "failure":
          case "unknown":
            if (record.state === "stopped") {
              deps.links.close(record.id);
            }
            return;
          default:
            return assertNever(connected);
        }
      }
      if (planReconciliation(record, seen).kind === "none") {
        if (record.state === "stopped") {
          deps.links.close(record.id);
        }
        return;
      }
      await reconcileWorkspace(deps, record.id, seen, continueRemoval);
    }),
  );
}
