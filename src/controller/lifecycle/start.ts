import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { IdSource } from "../../shared/id-source";
import type { HelloAnswer } from "../../shared/link/schemas";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostRecord } from "../../shared/records/hosts";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import type { HostEngine } from "../containers/host-engine";
import type { AuditTarget } from "../containers/startup-sequence";
import type { Logger } from "../diagnostics/logger";
import type { Problems } from "../diagnostics/problems";
import type { SecretRegistry } from "../diagnostics/redact";
import type { EngineAccess } from "../engine-results/engine";
import type { Refresher } from "../git-flow/refresh";
import type { HostStatus } from "../hosts/host-state";
import type { StartKind } from "../images/select-image";
import type { ManamurlDirectories } from "../installation/directories";
import { decideNestedEngine } from "../nested-engine/host-conditions";
import { gateRules } from "../network-access/rule-sources";
import type { WorkspaceNetworkInput } from "../network-access/workspace-access";
import type { ProjectRecords } from "../projects/project-records";
import type { SettingsState } from "../settings/settings-file";
import type { Store } from "../store/store";
import { abortableEngine } from "./abortable-engine";
import { closeLink } from "./close-link";
import { runControlled } from "./control";
import { endFailedStart } from "./failed-start";
import { type BeforeStart, readBeforeStart } from "./read-before-start";
import { stopContainers } from "./stop-containers";
import { ADOPTED_MESSAGE, changeState, type TransitionId } from "./transitions";
import type { WorkspaceLinks } from "./workspace-links";
import type { WorkspaceLocks } from "./workspace-lock";

export type StartStep = {
  name:
    | "images"
    | "repository"
    | "containers"
    | "audit"
    | "checkout"
    | "nested_engine"
    | "setup"
    | "agent";
  run(context: StartContext): Promise<Outcome<true>>;
};

export type StartContext = {
  workspaceId: string;
  kind: StartKind;
  signal: AbortSignal;
  deps: LifecycleDeps;
  host: LifecycleHost;
  before: BeforeStart;
  keep: boolean;
  hello?: HelloAnswer;
  targets: AuditTarget[];
};

export type LifecycleHost = {
  host: HostRecord;
  access: EngineAccess;
  engine: HostEngine;
  status(): HostStatus;
};

export type LifecycleDeps = {
  store: Store;
  clock: Clock;
  ids: IdSource;
  logger: Logger;
  problems: Problems;
  projects: ProjectRecords;
  refresher: Refresher;
  dirs: ManamurlDirectories;
  hostOf(hostId: string): Outcome<LifecycleHost, string>;
  steps: StartStep[];
  links: WorkspaceLinks;
  locks: WorkspaceLocks;
  registry: SecretRegistry;
  settings(): SettingsState;
};

export function networkInputOf(
  deps: LifecycleDeps,
  record: WorkspaceRecord,
): Outcome<WorkspaceNetworkInput, "bad_rule"> {
  const mode = record.startSettings.networkMode;
  if (mode === "open") {
    return success({ mode: "open" });
  }
  const gateMode = mode === "allowlist" ? "allowlist" : "public";
  const rawAllow = record.startSettings.allow;
  const allow = Array.isArray(rawAllow)
    ? rawAllow.filter((entry): entry is string => typeof entry === "string")
    : [];
  const rules = gateRules(gateMode, {
    workspace: allow,
    harness: [],
    logins: [],
    configuration: deps.settings().settings.allow,
  });
  switch (rules.kind) {
    case "success":
      return success({ mode: gateMode, rules: rules.value });
    case "failure":
    case "unknown":
      return failure("bad_rule", rules.message);
    default:
      return assertNever(rules);
  }
}

function startingTransition(state: WorkspaceRecord["state"]): TransitionId | undefined {
  switch (state) {
    case "stopped":
      return "T11";
    case "error":
      return "T12";
    case "running":
      return "T6";
    case "creating":
      return undefined;
    case "stopping":
    case "removing":
      return undefined;
    default:
      return assertNever(state);
  }
}

function abortReason(signal: AbortSignal): string {
  const reason: unknown = signal.reason;
  if (typeof reason === "string") {
    return reason;
  }
  if (reason instanceof Error) {
    return reason.message;
  }
  return reason === undefined ? "interrupted" : String(reason);
}

type Interrupted = { readonly kind: "interrupted"; readonly reason: string };

async function runStepWithSignal(
  step: StartStep,
  context: StartContext,
): Promise<Outcome<true> | Interrupted> {
  if (context.signal.aborted) {
    return { kind: "interrupted", reason: abortReason(context.signal) };
  }
  return await new Promise<Outcome<true> | Interrupted>((resolve, reject) => {
    let settled = false;
    const finish = (result: Outcome<true> | Interrupted): void => {
      if (settled) {
        return;
      }
      settled = true;
      context.signal.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onAbort = (): void => {
      finish({ kind: "interrupted", reason: abortReason(context.signal) });
    };
    context.signal.addEventListener("abort", onAbort, { once: true });
    void Promise.resolve()
      .then(() => step.run(context))
      .then(
        (result) => {
          finish(result);
        },
        (error: unknown) => {
          if (settled) {
            return;
          }
          settled = true;
          context.signal.removeEventListener("abort", onAbort);
          reject(error);
        },
      );
  });
}

export async function runSteps(
  deps: LifecycleDeps,
  workspaceId: string,
  run: {
    kind: StartKind;
    before: BeforeStart;
    keep: boolean;
    signal: AbortSignal;
  },
): Promise<Outcome<{ state: "running" }, string>> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${workspaceId}.`);
  }
  const hostResult = deps.hostOf(stored.item.hostId);
  switch (hostResult.kind) {
    case "failure":
      return failure(hostResult.reason, hostResult.message, hostResult.externalText);
    case "unknown":
      return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
    case "success":
      break;
    default:
      return assertNever(hostResult);
  }
  const abortable = abortableEngine(hostResult.value.engine, run.signal);
  const context: StartContext = {
    workspaceId,
    kind: run.kind,
    signal: run.signal,
    deps,
    host: { ...hostResult.value, engine: abortable.engine },
    before: run.before,
    keep: run.keep,
    ...(run.before.main === "running" ? { hello: run.before.hello } : {}),
    targets: [],
  };
  for (const step of deps.steps) {
    const since = deps.clock.now();
    const result = await runStepWithSignal(step, context);
    if (result.kind === "interrupted") {
      const reason = result.reason;
      if (reason === "stop_command" || reason === "removal_command") {
        const changed = await changeState(deps, workspaceId, "T5", {
          lifecycle: { stopCause: reason },
        });
        switch (changed.kind) {
          case "success":
            break;
          case "failure":
            await abortable.settled();
            return failure(changed.reason, changed.message, changed.externalText);
          case "unknown":
            await abortable.settled();
            return unknown(changed.cause, changed.message, changed.externalText);
          default:
            return assertNever(changed);
        }
        await closeLink(deps, workspaceId);
        const stopped = await stopContainers(hostResult.value.engine, workspaceId);
        switch (stopped.kind) {
          case "success":
          case "failure":
          case "unknown":
            break;
          default:
            return assertNever(stopped);
        }
        await abortable.settled();
        return failure("ended_by_command", "A command ended the start.");
      }
      return unknown("interrupted", reason);
    }
    switch (result.kind) {
      case "success":
        break;
      case "failure": {
        const version = await context.host.engine.read(["version", "--format", "json"]);
        if (version.kind === "success") {
          await endFailedStart(deps, workspaceId, { step: step.name, since, result });
        }
        return failure(result.reason, `${step.name}: ${result.message}`, result.externalText);
      }
      case "unknown": {
        const version = await context.host.engine.read(["version", "--format", "json"]);
        if (version.kind === "success") {
          await endFailedStart(deps, workspaceId, { step: step.name, since, result });
        }
        return unknown(result.cause, `${step.name}: ${result.message}`, result.externalText);
      }
      default:
        return assertNever(result);
    }
  }
  const changed = await changeState(deps, workspaceId, "T4");
  switch (changed.kind) {
    case "success":
      return success({ state: "running" });
    case "failure":
      return failure(changed.reason, changed.message, changed.externalText);
    case "unknown":
      return unknown(changed.cause, changed.message, changed.externalText);
    default:
      return assertNever(changed);
  }
}

export async function endStart(
  deps: LifecycleDeps,
  workspaceId: string,
  cause: "stop_command" | "removal_command",
): Promise<void> {
  const busy = deps.locks.busy(workspaceId);
  if (busy.found && busy.item === "start") {
    await deps.locks.abort(workspaceId, cause);
  }
}

export async function continueStart(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<{ state: "running" }, string>> {
  return await runControlled(deps, workspaceId, "start", async (signal) => {
    const stored = deps.store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      return failure("not_permitted", `There is no workspace ${workspaceId}.`);
    }
    const record = stored.item;
    if (record.state !== "creating") {
      if (record.state === "running") {
        return success({ state: "running" });
      }
      return failure("not_permitted", "The workspace is not in a start that can continue.");
    }
    const beforeResult = await readBeforeStart(deps, workspaceId);
    switch (beforeResult.kind) {
      case "success":
        break;
      case "failure":
        return failure(beforeResult.reason, beforeResult.message, beforeResult.externalText);
      case "unknown":
        return unknown(beforeResult.cause, beforeResult.message, beforeResult.externalText);
      default:
        return assertNever(beforeResult);
    }
    return await runSteps(deps, workspaceId, {
      kind: "other_start",
      before: beforeResult.value,
      keep: true,
      signal,
    });
  });
}

export async function startWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
  kind: StartKind,
): Promise<Outcome<{ state: "running" }, string>> {
  const beforeLock = deps.store.get(workspaceKind, [workspaceId]);
  if (!beforeLock.found) {
    return failure("absent", `There is no workspace ${workspaceId}.`);
  }
  if (beforeLock.item.archived) {
    return failure("archived", "The workspace is archived. Remove the archived mark first.");
  }
  if (beforeLock.item.state === "removing") {
    return failure("removing", "The workspace is in removal.");
  }
  return await runControlled(deps, workspaceId, "start", async (signal) => {
    const stored = deps.store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      return failure("absent", `There is no workspace ${workspaceId}.`);
    }
    const record = stored.item;
    if (record.lifecycle?.adopted === true) {
      return failure("adopted", ADOPTED_MESSAGE);
    }
    if (record.archived) {
      return failure("archived", "The workspace is archived. Remove the archived mark first.");
    }
    if (record.state === "removing") {
      return failure("removing", "The workspace is in removal.");
    }
    if (
      kind === "first_start" &&
      record.state === "running" &&
      record.supervisorInstance !== undefined
    ) {
      return success({ state: "running" });
    }
    const hostResult = deps.hostOf(record.hostId);
    switch (hostResult.kind) {
      case "failure":
        return failure(hostResult.reason, hostResult.message, hostResult.externalText);
      case "unknown":
        return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
      case "success":
        break;
      default:
        return assertNever(hostResult);
    }

    const transition = startingTransition(record.state);
    if (transition === undefined && record.state !== "creating") {
      return failure("not_permitted", `A start is not permitted from ${record.state}.`);
    }

    const beforeResult = await readBeforeStart(deps, workspaceId);
    switch (beforeResult.kind) {
      case "success":
        break;
      case "failure":
        return failure(beforeResult.reason, beforeResult.message, beforeResult.externalText);
      case "unknown":
        return unknown(beforeResult.cause, beforeResult.message, beforeResult.externalText);
      default:
        return assertNever(beforeResult);
    }
    const before = beforeResult.value;

    const agentRuns = before.main === "running" && before.agent === "running";
    if (record.startSettings.nested === true && !agentRuns) {
      const answer = decideNestedEngine(hostResult.value.status().facts);
      switch (answer.value) {
        case "not_possible":
          return failure(
            "nested_engine_not_possible",
            answer.failed.map((item) => item.repair).join("\n"),
          );
        case "not_known":
          deps.logger.log({
            level: "warn",
            event: "workspace.nested_engine_not_known",
            message: "It is not known if the host can run a nested engine.",
            code: "nested-engine-not-known",
            cause: answer.cause,
            workspace: workspaceId,
          });
          break;
        case "possible":
          break;
        default:
          return assertNever(answer);
      }
    }

    const applyTransition = async (
      id: TransitionId,
    ): Promise<Outcome<never, string> | undefined> => {
      const changed = await changeState(deps, workspaceId, id);
      switch (changed.kind) {
        case "success":
          return undefined;
        case "failure":
          return failure(changed.reason, changed.message, changed.externalText);
        case "unknown":
          return unknown(changed.cause, changed.message, changed.externalText);
        default:
          return assertNever(changed);
      }
    };

    if (before.main === "running" && before.agent === "running") {
      if (transition !== undefined) {
        const refused = await applyTransition(transition);
        if (refused !== undefined) {
          return refused;
        }
      }
      const running = await applyTransition("T4");
      if (running !== undefined) {
        return running;
      }
      return success({ state: "running" });
    }

    if (transition !== undefined) {
      const refused = await applyTransition(transition);
      if (refused !== undefined) {
        return refused;
      }
    }

    return await runSteps(deps, workspaceId, {
      kind,
      before,
      keep: false,
      signal,
    });
  });
}
