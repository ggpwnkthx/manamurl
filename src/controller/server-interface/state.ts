import { createHash } from "node:crypto";
import type {
  Host,
  HostFacts,
  Project,
  SeenMarkObject,
  TerminalInfo,
  Workspace,
} from "../../shared/api/state";
import { agentSeenParamsSchema } from "../../shared/api/state";
import { assertNever, Bug } from "../../shared/bug";
import type { ErrorCode } from "../../shared/errors/error-codes";
import {
  ABSENT,
  type Found,
  failure,
  found,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import { projectFields } from "../../shared/project-fields";
import { type HostRecord, hostKind } from "../../shared/records/hosts";
import { seenMarkKind } from "../../shared/records/kept";
import { type ProjectRecord, projectKind, workspaceKind } from "../../shared/records/projects";
import type { Controller } from "../components/start-controller";
import { statusOf, viewsOf } from "../components/workspace-access";
import type { HostFacts as RecordHostFacts } from "../hosts/examination";
import type { WorkspaceView } from "../lifecycle/workspace-view";
import type { Handler } from "./call-target";

function hostFactsObject(facts: RecordHostFacts): HostFacts {
  const result: HostFacts = { engine: facts.engine.kind };
  if (facts.engine.version.known) {
    result.engineVersion = facts.engine.version.value;
  }
  if (facts.engine.rootless.known) {
    result.rootless = facts.engine.rootless.value;
  }
  if (facts.engine.userNamespace.known) {
    result.userns = facts.engine.userNamespace.value;
  }
  if (facts.engine.seccomp.known) {
    result.seccomp = facts.engine.seccomp.value;
  }
  if (facts.engine.apparmor.known) {
    result.apparmor = facts.engine.apparmor.value;
  }
  if (facts.engine.selinux.known) {
    result.selinux = facts.engine.selinux.value;
  }
  if (facts.system.processor.known) {
    result.arch = facts.system.processor.value === "x86_64" ? "x64" : "arm64";
  }
  if (facts.system.system.known) {
    result.os = facts.system.system.value;
  }
  if (facts.system.processors.known) {
    result.cpus = facts.system.processors.value;
  }
  if (facts.system.memoryBytes.known) {
    result.memoryBytes = facts.system.memoryBytes.value;
  }
  return result;
}

export function hostObject(controller: Controller, record: HostRecord): Host {
  const status = controller.hosts.status(record.id);
  return {
    id: record.id,
    name: record.name,
    ...(record.ssh === undefined ? {} : { ssh: record.ssh }),
    ...(record.engine === undefined ? {} : { engine: record.engine }),
    logins: record.logins,
    maxWorkspaces: record.maxWorkspaces,
    state: status.state,
    ...(status.cause === undefined ? {} : { cause: status.cause }),
    ...(status.facts === undefined ? {} : { facts: hostFactsObject(status.facts) }),
    ...(status.lastGoodCheck === undefined ? {} : { lastCheck: status.lastGoodCheck }),
    containersKnown: status.state === "online" && status.containers.known,
  };
}

export function projectObject(record: ProjectRecord): Project {
  const fields = projectFields(record.settings);
  const candidate: Record<string, unknown> = {
    ...fields,
    id: record.id,
    name: record.name,
    source: record.source,
    ...(record.imageDigest === undefined ? {} : { imageDigest: record.imageDigest }),
  };
  if (typeof candidate.defaultBranch !== "string") {
    candidate.defaultBranch = "";
  }
  return candidate as unknown as Project;
}

function projectDefault(
  controller: Controller,
  projectId: string,
  name: string,
): string | undefined {
  const stored = controller.store.get(projectKind, [projectId]);
  if (!stored.found) {
    return undefined;
  }
  const fields = projectFields(stored.item.settings);
  const defaults = fields.defaults;
  if (typeof defaults !== "object" || defaults === null || Array.isArray(defaults)) {
    return undefined;
  }
  const value = (defaults as Record<string, unknown>)[name];
  return typeof value === "string" ? value : undefined;
}

// The identifier comes from the workspace, thus an incorrect one must not stop the answer for all objects.
function terminalKind(id: string): Found<TerminalInfo["kind"]> {
  const hyphen = id.indexOf("-");
  const prefix = hyphen < 0 ? id : id.slice(0, hyphen);
  switch (prefix) {
    case "agent":
    case "shell":
    case "setup":
    case "command":
      return found(prefix);
    default:
      return ABSENT;
  }
}

function terminalTitle(kind: TerminalInfo["kind"]): string {
  switch (kind) {
    case "agent":
      return "Agent";
    case "setup":
      return "Setup";
    case "shell":
      return "Shell";
    case "command":
      return "Command";
    default:
      return assertNever(kind);
  }
}

function terminalsOf(controller: Controller, workspaceId: string): TerminalInfo[] {
  const status = statusOf(controller, workspaceId);
  if (!status.found) {
    return [];
  }
  const terminals: TerminalInfo[] = [];
  for (const details of status.item.terminals().values()) {
    const read = terminalKind(details.terminal);
    if (!read.found) {
      continue;
    }
    const kind = read.item;
    terminals.push({
      id: details.terminal,
      title: terminalTitle(kind),
      kind,
      cols: details.cols,
      rows: details.rows,
      running: details.state === "running",
      ...(details.exitCode === null ? {} : { exitCode: details.exitCode }),
    });
  }
  return terminals;
}

export function workspaceObject(controller: Controller, view: WorkspaceView): Workspace {
  const stored = controller.store.get(workspaceKind, [view.workspaceId]);
  if (!stored.found) {
    throw new Bug(`There is no workspace ${view.workspaceId}.`);
  }
  const record = stored.item;
  const startHarness = record.startSettings.harness;
  const harness =
    typeof startHarness === "string"
      ? startHarness
      : (projectDefault(controller, record.projectId, "harness") ?? "");
  const startModel = record.startSettings.model;
  const model =
    typeof startModel === "string"
      ? startModel
      : projectDefault(controller, record.projectId, "model");
  const shown = view.shown.state;
  const route: Workspace["route"] =
    record.networkFault !== undefined
      ? "fail"
      : shown === "unreachable" || !view.own
        ? "not known"
        : "ok";
  return {
    id: record.id,
    name: record.name,
    projectId: record.projectId,
    hostId: record.hostId,
    harness,
    ...(model === undefined ? {} : { model }),
    branch: record.branch,
    base: record.baseCommit,
    ...(record.role === "orchestrator" ? { role: "orchestrator" as const } : {}),
    ...(record.parentId === undefined ? {} : { parentId: record.parentId }),
    state: record.state,
    shown,
    stateAt: record.lifecycle?.stateAt ?? 0,
    ...(view.shown.cause === null ? {} : { cause: view.shown.cause }),
    controlled: view.own,
    route,
    terminals: terminalsOf(controller, record.id),
  };
}

function sortedJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortedJsonValue);
  }
  if (typeof value === "object" && value !== null) {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = sortedJsonValue(record[key]);
    }
    return sorted;
  }
  return value;
}

function revisionOf(objects: Record<string, object[]>): string {
  const text = JSON.stringify(sortedJsonValue(objects));
  if (text === undefined) {
    throw new Bug("The state is not JSON data.");
  }
  return createHash("sha256").update(text).digest("hex");
}

function stateObjects(controller: Controller): Record<string, object[]> {
  const objects: Record<string, object[]> = {};
  const hosts = controller.store
    .list(hostKind)
    .map((stored) => hostObject(controller, stored.value));
  if (hosts.length > 0) {
    objects.host = hosts;
  }
  const projects = controller.store.list(projectKind).map((stored) => projectObject(stored.value));
  if (projects.length > 0) {
    objects.project = projects;
  }
  const workspaces = viewsOf(controller).map((view) => workspaceObject(controller, view));
  if (workspaces.length > 0) {
    objects.workspace = workspaces;
  }
  const seenMarks: SeenMarkObject[] = controller.store.list(seenMarkKind).map((stored) => ({
    workspaceId: stored.value.workspaceId,
    turn: stored.value.turn,
    at: stored.value.at,
  }));
  if (seenMarks.length > 0) {
    objects.seenMark = seenMarks;
  }
  return objects;
}

export function stateHandlers(controller: Controller): Map<string, Handler> {
  const stateHandler: Handler = {
    async run(): Promise<Outcome<unknown, ErrorCode>> {
      const objects = stateObjects(controller);
      return success({ revision: revisionOf(objects), objects });
    },
  };
  const agentSeenHandler: Handler = {
    async run(params: unknown): Promise<Outcome<unknown, ErrorCode>> {
      const parsed = agentSeenParamsSchema.safeParse(params);
      if (!parsed.success) {
        return failure("parameter-not-valid", "The parameters of agent.seen are not valid.");
      }
      const { id, turn } = parsed.data;
      const workspace = controller.store.get(workspaceKind, [id]);
      if (!workspace.found) {
        return failure("object-not-known", `There is no workspace ${id}.`);
      }
      const stored = controller.store.get(seenMarkKind, [id]);
      if (stored.found && turn <= stored.item.turn) {
        return success({ at: stored.item.at });
      }
      const at = controller.clock.now();
      const written = await controller.store.put(seenMarkKind, {
        workspaceId: id,
        turn,
        at,
      });
      switch (written.kind) {
        case "success":
          return success({ at });
        case "failure":
          return failure("store-not-writable", written.message);
        case "unknown":
          return unknown(written.cause, written.message);
        default:
          return assertNever(written);
      }
    },
  };
  return new Map<string, Handler>([
    ["state", stateHandler],
    ["agent.seen", agentSeenHandler],
  ]);
}

export function productHandlers(controller: Controller): Map<string, Handler> {
  const handlers = new Map<string, Handler>();
  for (const group of [stateHandlers(controller)]) {
    for (const [name, handler] of group) {
      if (handlers.has(name)) {
        throw new Bug(`The method ${name} has two handlers.`);
      }
      handlers.set(name, handler);
    }
  }
  return handlers;
}
