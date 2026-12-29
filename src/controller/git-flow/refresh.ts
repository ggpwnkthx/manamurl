import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { CAUSE_TEXT, failure, type Outcome, success, unknown } from "../../shared/outcome";
import { controllerFiles } from "../data-model/controller-files";
import type { ManamurlDirectories } from "../installation/directories";
import type { ProjectRecords } from "../projects/project-records";
import { fetchOrigin, listBranches } from "./mirror";
import type { GitRefusal } from "./run-git";

// GIT-2: the interval of the refresh of a project with a running workspace.
export const REFRESH_INTERVAL_MS = 120000;

export type RefresherDeps = {
  clock: Clock;
  records: ProjectRecords;
  directories: ManamurlDirectories;
  countRunning(projectId: string): number;
};

export type StartBase = {
  commit: string;
  stale?: { cause: string; at: number };
};

export interface Refresher {
  refresh(projectId: string): Promise<Outcome<true, GitRefusal | "not_found" | "not_saved">>;
  baseForStart(
    projectId: string,
    branch: string,
  ): Promise<Outcome<StartBase, GitRefusal | "no_base_commit" | "not_found">>;
  start(): void;
  stop(): Promise<void>;
}

type FetchResult = {
  readonly result: Outcome<true, GitRefusal>;
  readonly startedAt: number;
};

type PendingFetch = {
  readonly promise: Promise<FetchResult>;
  readonly resolve: (value: FetchResult | PromiseLike<FetchResult>) => void;
  readonly source: string;
};

type MirrorState = {
  active: Promise<FetchResult> | undefined;
  pending: PendingFetch | undefined;
};

export function createRefresher(deps: RefresherDeps): Refresher {
  const clock = deps.clock;
  const files = controllerFiles(deps.directories);
  const abort = new AbortController();
  let stopped = false;
  let cancelTick: (() => void) | undefined;
  const states = new Map<string, MirrorState>();
  const activeBatches = new Set<Promise<FetchResult>>();
  const runningRefreshes = new Set<
    Promise<Outcome<true, GitRefusal | "not_found" | "not_saved">>
  >();

  function interrupted(startedAt: number): FetchResult {
    return {
      result: unknown("interrupted", CAUSE_TEXT.interrupted),
      startedAt,
    };
  }

  function beginBatch(mirror: string, source: string, state: MirrorState): Promise<FetchResult> {
    const startedAt = clock.now();
    const batch = (async (): Promise<FetchResult> => {
      if (stopped) {
        return interrupted(startedAt);
      }
      const result = await fetchOrigin(clock, mirror, source, abort.signal);
      return { result, startedAt };
    })();
    state.active = batch;
    activeBatches.add(batch);
    void batch.then(() => {
      activeBatches.delete(batch);
      if (state.active === batch) {
        state.active = undefined;
      }
      const waiting = state.pending;
      state.pending = undefined;
      if (waiting === undefined) {
        if (state.active === undefined && states.get(mirror) === state) {
          states.delete(mirror);
        }
        return;
      }
      if (stopped) {
        waiting.resolve(interrupted(clock.now()));
        return;
      }
      waiting.resolve(beginBatch(mirror, waiting.source, state));
    });
    return batch;
  }

  function fetchFor(mirror: string, source: string): Promise<FetchResult> {
    if (stopped) {
      return Promise.resolve(interrupted(clock.now()));
    }
    let state = states.get(mirror);
    if (state === undefined) {
      state = { active: undefined, pending: undefined };
      states.set(mirror, state);
    }
    if (state.active === undefined) {
      return beginBatch(mirror, source, state);
    }
    if (state.pending === undefined) {
      let resolvePending: (value: FetchResult | PromiseLike<FetchResult>) => void = () => {
        throw new Bug("a pending fetch has no resolver");
      };
      const promise = new Promise<FetchResult>((resolve) => {
        resolvePending = resolve;
      });
      state.pending = { promise, resolve: resolvePending, source };
    }
    return state.pending.promise;
  }

  async function runRefresh(
    projectId: string,
  ): Promise<Outcome<true, GitRefusal | "not_found" | "not_saved">> {
    const existing = deps.records.get(projectId);
    if (!existing.found) {
      return failure("not_found", `There is no project ${projectId}.`);
    }
    const mirror = files.mirror(projectId);
    const fetched = await fetchFor(mirror, existing.item.source);
    const result = fetched.result;
    const updated = await deps.records.update(projectId, (old) => {
      switch (result.kind) {
        case "success": {
          const next = { ...old };
          delete next.refreshFailure;
          next.refreshedAt = fetched.startedAt;
          return success(next);
        }
        case "failure":
        case "unknown":
          return success({ ...old, refreshFailure: result.message });
        default:
          return assertNever(result);
      }
    });
    switch (updated.kind) {
      case "success":
        switch (result.kind) {
          case "success":
            return success(true);
          case "failure":
            return failure(result.reason, result.message, result.externalText);
          case "unknown":
            return unknown(result.cause, result.message, result.externalText);
          default:
            return assertNever(result);
        }
      case "failure":
        if (updated.reason === "not_found") {
          return failure("not_found", updated.message, updated.externalText);
        }
        return failure("not_saved", updated.message, updated.externalText);
      case "unknown":
        return unknown(updated.cause, updated.message, updated.externalText);
      default:
        return assertNever(updated);
    }
  }

  function refresh(
    projectId: string,
  ): Promise<Outcome<true, GitRefusal | "not_found" | "not_saved">> {
    if (stopped) {
      return Promise.resolve(unknown("interrupted", CAUSE_TEXT.interrupted));
    }
    const running = runRefresh(projectId);
    runningRefreshes.add(running);
    const remove = () => {
      runningRefreshes.delete(running);
    };
    void running.then(remove, remove);
    return running;
  }

  async function baseForStart(
    projectId: string,
    branch: string,
  ): Promise<Outcome<StartBase, GitRefusal | "no_base_commit" | "not_found">> {
    const refreshed = await refresh(projectId);
    if (refreshed.kind === "failure" && refreshed.reason === "not_found") {
      return failure("not_found", refreshed.message, refreshed.externalText);
    }
    const mirror = files.mirror(projectId);
    const listed = await listBranches(clock, mirror);
    switch (listed.kind) {
      case "success":
        break;
      case "failure":
        return failure(listed.reason, listed.message, listed.externalText);
      case "unknown":
        return unknown(listed.cause, listed.message, listed.externalText);
      default:
        return assertNever(listed);
    }

    let stale: { cause: string; at: number } | undefined;
    if (refreshed.kind !== "success") {
      const current = deps.records.get(projectId);
      if (!current.found) {
        return failure("not_found", `There is no project ${projectId}.`);
      }
      stale = {
        cause: current.item.refreshFailure ?? refreshed.message,
        at: current.item.refreshedAt ?? 0,
      };
    }

    const foundBranch = listed.value.find((entry) => entry.name === branch);
    if (foundBranch === undefined) {
      const suffix = stale === undefined ? "" : ` Last refresh: ${stale.cause}.`;
      return failure("no_base_commit", `The mirror has no branch ${branch}.${suffix}`);
    }
    if (stale === undefined) {
      return success({ commit: foundBranch.commit });
    }
    return success({ commit: foundBranch.commit, stale });
  }

  function start(): void {
    if (stopped || cancelTick !== undefined) {
      return;
    }
    const tick = () => {
      cancelTick = undefined;
      if (stopped) {
        return;
      }
      for (const project of deps.records.list()) {
        if (deps.countRunning(project.id) > 0) {
          void refresh(project.id);
        }
      }
      if (!stopped) {
        cancelTick = clock.after(REFRESH_INTERVAL_MS, tick);
      }
    };
    cancelTick = clock.after(REFRESH_INTERVAL_MS, tick);
  }

  async function stop(): Promise<void> {
    stopped = true;
    if (cancelTick !== undefined) {
      cancelTick();
      cancelTick = undefined;
    }
    abort.abort();
    for (const state of states.values()) {
      const waiting = state.pending;
      state.pending = undefined;
      if (waiting !== undefined) {
        waiting.resolve(interrupted(clock.now()));
      }
    }
    await Promise.allSettled([...activeBatches, ...runningRefreshes]);
  }

  return { refresh, baseForStart, start, stop };
}
