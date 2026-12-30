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
import type { EngineAccess } from "../engine-results/engine";
import type { Refresher } from "../git-flow/refresh";
import type { HostStatus } from "../hosts/host-state";
import type { StartKind } from "../images/select-image";
import type { ManamurlDirectories } from "../installation/directories";
import { gateRules } from "../network-access/rule-sources";
import type { WorkspaceNetworkInput } from "../network-access/workspace-access";
import type { ProjectRecords } from "../projects/project-records";
import type { Store } from "../store/store";
import type { WorkspaceLinks } from "./workspace-links";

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
};

export function networkInputOf(
  deps: LifecycleDeps,
  record: WorkspaceRecord,
): Outcome<WorkspaceNetworkInput, "bad_rule"> {
  void deps;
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
    configuration: [],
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

async function writeState(
  deps: LifecycleDeps,
  workspaceId: string,
  state: WorkspaceRecord["state"],
): Promise<Outcome<true, string>> {
  const result = await deps.store.transact<string>((tx) => {
    const existing = tx.get(workspaceKind, [workspaceId]);
    if (!existing.found) {
      return failure("absent", `There is no workspace ${workspaceId}.`);
    }
    tx.put(workspaceKind, { ...existing.item, state });
    return success(true);
  });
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
}

export async function startWorkspace(
  deps: LifecycleDeps,
  workspaceId: string,
  kind: StartKind,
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

  const creating = await writeState(deps, workspaceId, "creating");
  switch (creating.kind) {
    case "failure":
      return failure(creating.reason, creating.message, creating.externalText);
    case "unknown":
      return unknown(creating.cause, creating.message, creating.externalText);
    case "success":
      break;
    default:
      return assertNever(creating);
  }

  const context: StartContext = {
    workspaceId,
    kind,
    signal: new AbortController().signal,
    deps,
    host: hostResult.value,
    targets: [],
  };
  for (const step of deps.steps) {
    const result = await step.run(context);
    switch (result.kind) {
      case "success":
        break;
      case "failure":
        return failure(result.reason, `${step.name}: ${result.message}`, result.externalText);
      case "unknown":
        return unknown(result.cause, `${step.name}: ${result.message}`, result.externalText);
      default:
        return assertNever(result);
    }
  }

  const running = await writeState(deps, workspaceId, "running");
  switch (running.kind) {
    case "failure":
      return failure(running.reason, running.message, running.externalText);
    case "unknown":
      return unknown(running.cause, running.message, running.externalText);
    case "success":
      return success({ state: "running" });
    default:
      return assertNever(running);
  }
}
