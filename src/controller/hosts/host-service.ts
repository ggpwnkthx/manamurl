import { userInfo } from "node:os";
import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { HostObjectEnd } from "../../shared/host-removal-view";
import type { HostView } from "../../shared/host-view";
import type { IdSource } from "../../shared/id-source";
import { type Known, known, notKnown, showKnown } from "../../shared/known";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostRecord } from "../../shared/records/hosts";
import { projectKind } from "../../shared/records/projects";
import { removeHostRecords } from "../data-model/remove-others";
import type { Problems } from "../diagnostics/problems";
import type { ContainerData } from "../engine-results/container-list";
import type { Store } from "../store/store";
import { startCheckLoop } from "./check-loop";
import { examineHost, type HostAccess } from "./examination";
import { checkHost, type ReconcileHost } from "./host-check";
import { cleanHost } from "./host-cleanup";
import { DEFAULT_MAX_WORKSPACES, type HostRecords, type HostStoreRefusal } from "./host-records";
import { mayRemoveHost, type RemovalRefusal, readHostUse } from "./host-removal";
import type { HostStatus } from "./host-state";
import {
  checkHostChange,
  checkNewHost,
  type HostChange,
  type HostRefusal,
  type NewHost,
} from "./host-values";
import { noticeStatusChange } from "./offline-notice";
import type { EnginePrograms } from "./select-engine";

export type HostServiceDeps = {
  store: Store;
  records: HostRecords;
  clock: Clock;
  ids: IdSource;
  accessOf: (host: HostRecord) => Outcome<HostAccess, "not_supported">;
  countWorkspaces: (hostId: string) => number;
  canRead: (path: string) => boolean;
  onOnline?: (hostId: string) => void;
};

export interface HostService {
  add(
    input: NewHost,
  ): Promise<
    Outcome<
      { host: HostRecord; status: HostStatus },
      HostRefusal | HostStoreRefusal | "same_engine"
    >
  >;
  change(
    hostId: string,
    change: HostChange,
  ): Promise<Outcome<HostRecord, HostRefusal | HostStoreRefusal>>;
  status(hostId: string): HostStatus;
  remove(
    hostId: string,
  ): Promise<Outcome<{ stays: HostObjectEnd[] }, RemovalRefusal | "not_found" | "not_saved">>;
  view(hostId: string): Outcome<HostView, "not_found">;
  access(hostId: string): Outcome<HostAccess, "not_found" | "not_supported">;
  startChecks(): void;
  stopChecks(): void;
}

function logoutAccount(host: HostRecord): string {
  const target = host.ssh?.target;
  if (target !== undefined) {
    const at = target.lastIndexOf("@");
    if (at > 0) {
      return target.slice(0, at);
    }
  }
  return userInfo().username;
}

function viewOf(record: HostRecord, status: HostStatus): HostView {
  const warnings: string[] = [];
  if (status.state === "online" && !status.containers.known) {
    warnings.push(`The containers on ${record.name} are ${showKnown(status.containers, String)}.`);
  }
  const facts = status.facts;
  const rootless = facts?.engine.rootless;
  const endsAtLogout = facts?.system.endsProcessesAtLogout;
  if (rootless?.known && rootless.value && endsAtLogout?.known && endsAtLogout.value) {
    warnings.push(
      `Containers on ${record.name} stop at logout. Run loginctl enable-linger ${logoutAccount(record)}.`,
    );
  }
  let engine: Known<string>;
  if (facts === undefined) {
    engine = notKnown(status.cause ?? "the host was not examined");
  } else if (!facts.engine.version.known) {
    engine = notKnown(facts.engine.version.cause);
  } else {
    engine = known(`${facts.engine.kind} ${facts.engine.version.value}`, facts.engine.version.at);
  }
  const containerCount: Known<number> = status.containers.known
    ? known(status.containers.value.length, status.containers.at)
    : notKnown(status.containers.cause);
  const view: HostView = {
    id: record.id,
    name: record.name,
    state: status.state,
    ...(status.cause === undefined ? {} : { cause: status.cause }),
    ...(status.hint === undefined ? {} : { hint: status.hint }),
    ...(record.lastGoodCheck === undefined ? {} : { lastGoodCheck: record.lastGoodCheck }),
    engine,
    containerCount,
    ...(status.load === undefined ? {} : { load: status.load }),
    warnings,
  };
  return view;
}

export function sshHint(target: string, externalText: string): string | undefined {
  if (
    externalText.includes("Host key verification failed") ||
    externalText.includes("authenticity of host")
  ) {
    return `ssh ${target}`;
  }
  return undefined;
}

export function localAccess(
  programs: EnginePrograms,
  clock: Clock,
  ids: IdSource,
): HostServiceDeps["accessOf"] {
  return (host) => {
    if (host.ssh !== undefined) {
      return failure("not_supported", "remote hosts come with M3-S13");
    }
    return success({ route: { kind: "local" }, programs, clock, ids });
  };
}

function startingContainers(): Known<never> {
  return notKnown("no host check since the start");
}

function withLastGoodCheck(status: HostStatus, lastGoodCheck: number | undefined): HostStatus {
  if (lastGoodCheck === undefined) {
    return status;
  }
  return { ...status, lastGoodCheck };
}

function offlineStatus(
  host: HostRecord,
  cause: string,
  externalText: string | undefined,
  previous?: HostStatus,
): HostStatus {
  const hint =
    host.ssh !== undefined && externalText !== undefined
      ? sshHint(host.ssh.target, externalText)
      : undefined;
  const base: HostStatus = {
    state: "offline",
    cause,
    containers: notKnown(cause),
  };
  const withHint: HostStatus = hint === undefined ? base : { ...base, hint };
  return withLastGoodCheck(withHint, previous?.lastGoodCheck ?? host.lastGoodCheck);
}

function firstHostName(
  hosts: readonly HostRecord[],
  added: HostRecord,
  examinationMessage: string,
): string {
  const first = hosts.find(
    (host) =>
      host.id !== added.id && examinationMessage === `the host "${host.name}" has the same engine`,
  );
  if (first !== undefined) {
    return first.name;
  }
  const prefix = 'the host "';
  const suffix = '" has the same engine';
  if (examinationMessage.startsWith(prefix) && examinationMessage.endsWith(suffix)) {
    return examinationMessage.slice(prefix.length, examinationMessage.length - suffix.length);
  }
  throw new Bug(`the examination of host ${added.id} gave same_engine with an unexpected message`);
}

function offlineStays(projectIds: ReadonlySet<string>): HostObjectEnd[] {
  const entries: HostObjectEnd[] = [];
  for (const id of projectIds) {
    entries.push({
      object: `manamurl-repo-${id}`,
      kind: "volume",
      result: "stays",
      cause: "the host is offline",
    });
  }
  entries.push({
    object: "images of Manamurl",
    kind: "image",
    result: "stays",
    cause: "the host is offline",
  });
  return entries;
}

export function createHostService(
  deps: HostServiceDeps & {
    reconcile: ReconcileHost;
    problems: Problems;
    countRunning: (hostId: string) => number;
  },
): HostService;
export function createHostService(
  deps: HostServiceDeps & { reconcile: ReconcileHost },
): HostService;
export function createHostService(deps: HostServiceDeps): HostService;
export function createHostService(
  deps: HostServiceDeps & {
    reconcile?: ReconcileHost;
    problems?: Problems;
    countRunning?: (hostId: string) => number;
  },
): HostService {
  const statuses = new Map<string, HostStatus>();
  const loops = new Map<string, { stop(): void }>();
  const reconcileHost: ReconcileHost = deps.reconcile ?? (async () => {});
  const keptContainers = new Map<string, readonly ContainerData[]>();
  const keepContainers: ReconcileHost = async (hostId, containers) => {
    keptContainers.set(hostId, containers);
  };
  const countRunning = deps.countRunning ?? (() => 0);
  let checksStarted = false;

  function presentHost(host: HostRecord): HostRecord {
    const current = deps.records.get(host.id);
    return current.found ? current.item : host;
  }

  function startingStatus(host?: HostRecord): HostStatus {
    const base: HostStatus = { state: "connecting", containers: startingContainers() };
    return withLastGoodCheck(base, host?.lastGoodCheck);
  }

  function setStatus(host: HostRecord, status: HostStatus): void {
    const before = statuses.get(host.id) ?? startingStatus(host);
    statuses.set(host.id, status);
    if (before.state !== "online" && status.state === "online") {
      deps.onOnline?.(host.id);
    }
    if (deps.problems !== undefined) {
      noticeStatusChange(
        { problems: deps.problems, ids: deps.ids },
        host,
        before,
        status,
        countRunning(host.id),
      );
    }
  }

  async function storeCheckedStatus(host: HostRecord, status: HostStatus): Promise<void> {
    setStatus(host, status);
    const containers = keptContainers.get(host.id);
    if (containers === undefined) {
      return;
    }
    keptContainers.delete(host.id);
    await reconcileHost(host.id, containers);
  }

  function stopLoop(hostId: string): void {
    statuses.delete(hostId);
    const loop = loops.get(hostId);
    if (loop !== undefined) {
      loops.delete(hostId);
      loop.stop();
    }
  }

  async function examineStatus(hostId: string): Promise<HostStatus> {
    const existing = deps.records.get(hostId);
    if (!existing.found) {
      stopLoop(hostId);
      return startingStatus();
    }
    const accessResult = deps.accessOf(existing.item);
    switch (accessResult.kind) {
      case "failure":
      case "unknown":
        return offlineStatus(
          existing.item,
          accessResult.message,
          accessResult.externalText,
          statuses.get(hostId),
        );
      case "success":
        break;
      default:
        return assertNever(accessResult);
    }
    const examined = await examineHost(accessResult.value, deps.records, hostId);
    const current = deps.records.get(hostId);
    if (!current.found) {
      stopLoop(hostId);
      return startingStatus();
    }
    switch (examined.kind) {
      case "success": {
        const status: HostStatus = {
          state: "online",
          facts: examined.value,
          containers: startingContainers(),
        };
        return withLastGoodCheck(
          status,
          statuses.get(hostId)?.lastGoodCheck ?? current.item.lastGoodCheck,
        );
      }
      case "failure":
      case "unknown":
        return offlineStatus(
          current.item,
          examined.message,
          examined.externalText,
          statuses.get(hostId),
        );
      default:
        return assertNever(examined);
    }
  }

  async function checkStatus(hostId: string): Promise<HostStatus> {
    const existing = deps.records.get(hostId);
    if (!existing.found) {
      stopLoop(hostId);
      return startingStatus();
    }
    const accessResult = deps.accessOf(existing.item);
    switch (accessResult.kind) {
      case "failure":
      case "unknown":
        return offlineStatus(
          existing.item,
          accessResult.message,
          accessResult.externalText,
          statuses.get(hostId),
        );
      case "success":
        break;
      default:
        return assertNever(accessResult);
    }
    const current = statuses.get(hostId) ?? startingStatus(existing.item);
    const engineKind = existing.item.engine ?? current.facts?.engine.kind;
    if (engineKind === undefined) {
      return offlineStatus(existing.item, "the host has no engine", undefined, current);
    }
    return checkHost(
      {
        records: deps.records,
        clock: deps.clock,
        reconcile: keepContainers,
        starts: () => ({ inProgress: 0, failedInLastHour: 0 }),
      },
      hostId,
      accessResult.value.programs[engineKind],
      current,
    );
  }

  function attachLoop(hostId: string): void {
    if (!checksStarted || loops.has(hostId)) {
      return;
    }
    let stopRequested = false;
    let checkedStatus: HostStatus | undefined;
    const stopThis = (): void => {
      statuses.delete(hostId);
      stopRequested = true;
      const loop = loops.get(hostId);
      if (loop !== undefined) {
        loops.delete(hostId);
        loop.stop();
      }
    };
    const loop = startCheckLoop({
      clock: deps.clock,
      check: async () => {
        const existing = deps.records.get(hostId);
        if (!existing.found) {
          stopThis();
          return startingStatus();
        }
        const status = await checkStatus(hostId);
        const current = deps.records.get(hostId);
        if (!current.found) {
          keptContainers.delete(hostId);
          return status;
        }
        await storeCheckedStatus(current.item, status);
        checkedStatus = status;
        return status;
      },
      examine: async () => {
        const existing = deps.records.get(hostId);
        if (!existing.found) {
          stopThis();
          return startingStatus();
        }
        return examineStatus(hostId);
      },
      onStatus: (status) => {
        if (checkedStatus === status) {
          checkedStatus = undefined;
          return;
        }
        const existing = deps.records.get(hostId);
        if (!existing.found) {
          statuses.delete(hostId);
          stopThis();
          return;
        }
        setStatus(existing.item, status);
      },
    });
    if (stopRequested) {
      loop.stop();
      return;
    }
    loops.set(hostId, loop);
  }

  return {
    async add(input) {
      const checked = checkNewHost(input, deps.records.list(), deps.canRead);
      switch (checked.kind) {
        case "failure":
          return failure(checked.reason, checked.message, checked.externalText);
        case "unknown":
          return unknown(checked.cause, checked.message, checked.externalText);
        case "success":
          break;
        default:
          return assertNever(checked);
      }

      const record: Omit<HostRecord, "id"> = {
        name: checked.value.name,
        ssh: checked.value.ssh,
        ...(input.engine === undefined ? {} : { engine: input.engine }),
        logins: input.logins ?? false,
        maxWorkspaces: DEFAULT_MAX_WORKSPACES,
      };
      const addedResult = await deps.records.add(record);
      switch (addedResult.kind) {
        case "success":
          break;
        case "failure":
          return failure(addedResult.reason, addedResult.message, addedResult.externalText);
        case "unknown":
          return unknown(addedResult.cause, addedResult.message, addedResult.externalText);
        default:
          return assertNever(addedResult);
      }
      const added = addedResult.value;
      setStatus(added, startingStatus());
      const finishAdded = (status: HostStatus) => {
        if (checksStarted) {
          attachLoop(added.id);
        }
        return success({ host: presentHost(added), status });
      };

      const accessResult = deps.accessOf(added);
      switch (accessResult.kind) {
        case "failure":
        case "unknown": {
          const status: HostStatus = {
            state: "offline",
            cause: accessResult.message,
            containers: startingContainers(),
          };
          setStatus(added, status);
          return finishAdded(status);
        }
        case "success":
          break;
        default:
          return assertNever(accessResult);
      }

      const examined = await examineHost(accessResult.value, deps.records, added.id);
      switch (examined.kind) {
        case "success": {
          const status: HostStatus = {
            state: "online",
            facts: examined.value,
            containers: startingContainers(),
          };
          setStatus(added, status);
          return finishAdded(status);
        }
        case "failure": {
          if (examined.reason === "same_engine") {
            const removed = await deps.records.remove(added.id);
            switch (removed.kind) {
              case "success":
                break;
              case "failure":
                return failure(removed.reason, removed.message, removed.externalText);
              case "unknown":
                return unknown(removed.cause, removed.message, removed.externalText);
              default:
                return assertNever(removed);
            }
            statuses.delete(added.id);
            const first = firstHostName(deps.records.list(), added, examined.message);
            return failure(
              "same_engine",
              `the hosts "${first}" and "${added.name}" have the same engine`,
            );
          }
          const status = offlineStatus(added, examined.message, examined.externalText);
          setStatus(added, status);
          return finishAdded(status);
        }
        case "unknown": {
          const status = offlineStatus(added, examined.message, examined.externalText);
          setStatus(added, status);
          return finishAdded(status);
        }
        default:
          return assertNever(examined);
      }
    },

    async change(hostId, change) {
      const existing = deps.records.get(hostId);
      if (!existing.found) {
        return failure("absent", `there is no host ${hostId}`);
      }
      const checked = checkHostChange(
        existing.item,
        change,
        deps.records.list(),
        deps.countWorkspaces(hostId),
      );
      let next: HostRecord;
      switch (checked.kind) {
        case "failure":
          return failure(checked.reason, checked.message, checked.externalText);
        case "unknown":
          return unknown(checked.cause, checked.message, checked.externalText);
        case "success":
          next = checked.value;
          break;
        default:
          return assertNever(checked);
      }
      const targetEngine =
        change.engine !== undefined && change.engine !== existing.item.engine
          ? change.engine
          : undefined;
      const updated = await deps.records.update(hostId, (current) => {
        let applied: HostRecord = { ...current };
        if (change.name !== undefined) {
          applied = { ...applied, name: next.name };
        }
        if (change.logins !== undefined) {
          applied = { ...applied, logins: next.logins };
        }
        if (change.maxWorkspaces !== undefined) {
          applied = { ...applied, maxWorkspaces: next.maxWorkspaces };
        }
        if (targetEngine !== undefined && current.engine !== targetEngine) {
          const { mark, ...withoutMark } = applied;
          applied =
            mark === undefined
              ? { ...applied, engine: targetEngine }
              : { ...withoutMark, engine: targetEngine };
        }
        return applied;
      });
      switch (updated.kind) {
        case "success":
          return success(updated.value);
        case "failure":
          return failure(updated.reason, updated.message, updated.externalText);
        case "unknown":
          return unknown(updated.cause, updated.message, updated.externalText);
        default:
          return assertNever(updated);
      }
    },

    status(hostId) {
      const current = statuses.get(hostId);
      if (current !== undefined) {
        return current;
      }
      const existing = deps.records.get(hostId);
      return startingStatus(existing.found ? existing.item : undefined);
    },

    async remove(hostId) {
      const existing = deps.records.get(hostId);
      if (!existing.found) {
        return failure("not_found", "The host is not in the store.");
      }
      const host = existing.item;
      const use = readHostUse(deps.store, hostId);
      const allowed = mayRemoveHost(hostId, use);
      switch (allowed.kind) {
        case "failure":
          return failure(allowed.reason, allowed.message, allowed.externalText);
        case "unknown":
          return unknown(allowed.cause, allowed.message, allowed.externalText);
        case "success":
          break;
        default:
          return assertNever(allowed);
      }
      const projectIds = new Set(deps.store.list(projectKind).map((stored) => stored.value.id));
      const status = statuses.get(hostId) ?? startingStatus(host);
      let stays: HostObjectEnd[];
      if (status.state === "online") {
        const accessResult = deps.accessOf(host);
        const engineKind = host.engine ?? status.facts?.engine.kind;
        switch (accessResult.kind) {
          case "success":
            if (engineKind === undefined) {
              stays = offlineStays(projectIds);
            } else {
              const cleaned = await cleanHost(accessResult.value.programs[engineKind], projectIds);
              stays = cleaned.filter((entry) => entry.result === "stays");
            }
            break;
          case "failure":
            stays = offlineStays(projectIds);
            break;
          case "unknown":
            stays = offlineStays(projectIds);
            break;
          default:
            return assertNever(accessResult);
        }
      } else {
        stays = offlineStays(projectIds);
      }
      const hadLoop = loops.has(hostId);
      stopLoop(hostId);
      const removed = await removeHostRecords(deps.store, hostId);
      switch (removed.kind) {
        case "success":
          return success({ stays });
        case "failure":
          if (hadLoop) {
            attachLoop(hostId);
          }
          return failure("not_saved", removed.message, removed.externalText);
        case "unknown":
          if (hadLoop) {
            attachLoop(hostId);
          }
          return failure("not_saved", removed.message, removed.externalText);
        default:
          return assertNever(removed);
      }
    },

    view(hostId) {
      const existing = deps.records.get(hostId);
      if (!existing.found) {
        return failure("not_found", "The host is not in the store.");
      }
      const current = statuses.get(hostId) ?? startingStatus(existing.item);
      return success(viewOf(existing.item, current));
    },

    access(hostId) {
      const existing = deps.records.get(hostId);
      if (!existing.found) {
        return failure("not_found", "The host is not in the store.");
      }
      return deps.accessOf(existing.item);
    },

    startChecks() {
      if (checksStarted) {
        return;
      }
      checksStarted = true;
      for (const host of deps.records.list()) {
        attachLoop(host.id);
      }
    },

    stopChecks() {
      checksStarted = false;
      for (const loop of loops.values()) {
        loop.stop();
      }
      loops.clear();
    },
  };
}
