import { assertNever, Bug } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { KnownValues } from "../../shared/project-settings";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { controllerFiles } from "../data-model/controller-files";
import { createWorkspaceRecord } from "../data-model/create";
import { uniqueWorkspaceName } from "../data-model/names";
import { runGit } from "../git-flow/run-git";
import { keepBase } from "../git-flow/workspace-refs";
import { mayStartOn } from "../hosts/start-permission";
import { decideNestedEngine } from "../nested-engine/host-conditions";
import { mayStartProject } from "../projects/setting-problems";
import { valuesForWorkspace, type WorkspaceValues } from "../projects/workspace-values";
import { type LifecycleDeps, startWorkspace } from "./start";

export type CreateInput = {
  projectId: string;
  hostId: string;
  name?: string;
  taskPrompt: string;
  role?: WorkspaceRecord["role"];
  parentId?: string;
  branch?: string;
  base?: string;
  values?: Partial<WorkspaceValues>;
  known?: KnownValues;
};

export type CreatedStart = {
  workspaceId: string;
  stale?: { cause: string; at: number };
};

async function deleteRecord(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<true, "not_saved">> {
  const deleted = await deps.store.transact<string>((tx) => {
    tx.delete({ kind: "workspace", parts: [workspaceId] });
    return success(true);
  });
  switch (deleted.kind) {
    case "success":
      return success(true);
    case "failure":
    case "unknown":
      return failure("not_saved", deleted.message, deleted.externalText);
    default:
      return assertNever(deleted);
  }
}

export async function makeWorkspaceRecord(
  deps: LifecycleDeps,
  input: CreateInput,
): Promise<Outcome<CreatedStart, string>> {
  const settings = deps.settings().mayMakeWorkspace;
  switch (settings.kind) {
    case "success":
      break;
    case "failure":
      return settings;
    case "unknown":
      return settings;
    default:
      return assertNever(settings);
  }
  const storedProject = deps.projects.get(input.projectId);
  if (!storedProject.found) {
    return failure("not_found", `There is no project ${input.projectId}.`);
  }
  const project = storedProject.item;

  const hostResult = deps.hostOf(input.hostId);
  switch (hostResult.kind) {
    case "success":
      break;
    case "failure":
      return failure(hostResult.reason, hostResult.message, hostResult.externalText);
    case "unknown":
      return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
    default:
      return assertNever(hostResult);
  }
  const host = hostResult.value;

  const permittedOnHost = mayStartOn(host.host, host.status());
  switch (permittedOnHost.kind) {
    case "success":
      break;
    case "failure":
      return failure(permittedOnHost.reason, permittedOnHost.message, permittedOnHost.externalText);
    case "unknown":
      return unknown(permittedOnHost.cause, permittedOnHost.message, permittedOnHost.externalText);
    default:
      return assertNever(permittedOnHost);
  }

  if (input.known !== undefined) {
    const permittedInProject = mayStartProject(project, input.values ?? {}, input.known);
    switch (permittedInProject.kind) {
      case "success":
        break;
      case "failure":
        return failure(
          permittedInProject.reason,
          permittedInProject.message,
          permittedInProject.externalText,
        );
      case "unknown":
        return unknown(
          permittedInProject.cause,
          permittedInProject.message,
          permittedInProject.externalText,
        );
      default:
        return assertNever(permittedInProject);
    }
  }

  const startSettings = valuesForWorkspace(input.values ?? {}, project);
  if (startSettings.nested === true) {
    const answer = decideNestedEngine(host.status().facts);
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
        });
        break;
      case "possible":
        break;
      default:
        return assertNever(answer);
    }
  }

  const mirror = controllerFiles(deps.dirs).mirror(input.projectId);
  let baseCommit: string;
  let stale: { cause: string; at: number } | undefined;
  if (input.base !== undefined) {
    if (!/^[0-9a-f]{40}$/.test(input.base)) {
      const cleaned = stripControlCharacters(outsideText(input.base, "agent"));
      const shown = [...cleaned].slice(0, 64).join("");
      return failure("no_base_commit", `The base commit ${shown} is not in the mirror.`);
    }
    const check = await runGit(deps.clock, {
      directory: mirror,
      args: ["cat-file", "-e", `${input.base}^{commit}`],
    });
    switch (check.kind) {
      case "success":
        baseCommit = input.base;
        break;
      case "failure":
      case "unknown":
        return failure("no_base_commit", `The base commit ${input.base} is not in the mirror.`);
      default:
        return assertNever(check);
    }
  } else {
    const projectBranch = project.settings.mainBranch;
    const branch = input.branch ?? (typeof projectBranch === "string" ? projectBranch : "");
    const base = await deps.refresher.baseForStart(input.projectId, branch);
    switch (base.kind) {
      case "success":
        baseCommit = base.value.commit;
        stale = base.value.stale;
        break;
      case "failure":
        return failure(base.reason, base.message, base.externalText);
      case "unknown":
        return unknown(base.cause, base.message, base.externalText);
      default:
        return assertNever(base);
    }
  }

  const taken = new Set(deps.store.list(workspaceKind).map((stored) => stored.value.name));
  const candidateTexts: readonly (string | undefined)[] = [
    input.name,
    input.taskPrompt.split("\n")[0],
    "workspace",
  ];
  let name: string | undefined;
  for (const text of candidateTexts) {
    if (text === undefined) {
      continue;
    }
    const candidate = uniqueWorkspaceName(text, taken);
    switch (candidate.kind) {
      case "success":
        name = candidate.value;
        break;
      case "failure":
        continue;
      case "unknown":
        return unknown(candidate.cause, candidate.message, candidate.externalText);
      default:
        return assertNever(candidate);
    }
    if (name !== undefined) {
      break;
    }
  }
  if (name === undefined) {
    throw new Bug("no workspace name could be made");
  }

  const record = {
    name,
    projectId: input.projectId,
    hostId: input.hostId,
    state: "creating",
    role: input.role ?? "independent",
    agentStartMark: "none",
    branch: `manamurl/${name}`,
    baseCommit,
    ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
    startSettings,
    archived: false,
    pinned: false,
    lifecycle: {
      taskPrompt: input.taskPrompt,
      attempt: 1,
      adopted: false,
      made: true,
      promptTyped: false,
      stateAt: deps.clock.now(),
    },
  };
  const created = await createWorkspaceRecord(deps.store, deps.ids, record);
  switch (created.kind) {
    case "success":
      break;
    case "failure":
      return failure(created.reason, created.message, created.externalText);
    case "unknown":
      return unknown(created.cause, created.message, created.externalText);
    default:
      return assertNever(created);
  }
  const workspaceId = created.value.id;

  const kept = await keepBase(deps.clock, mirror, workspaceId, baseCommit);
  switch (kept.kind) {
    case "success":
      return success({
        workspaceId,
        ...(stale === undefined ? {} : { stale }),
      });
    case "failure":
    case "unknown": {
      const deleted = await deleteRecord(deps, workspaceId);
      switch (deleted.kind) {
        case "success":
          if (kept.kind === "failure") {
            return failure(kept.reason, kept.message, kept.externalText);
          }
          return unknown(kept.cause, kept.message, kept.externalText);
        case "failure":
          return failure(deleted.reason, deleted.message, deleted.externalText);
        case "unknown":
          return failure("not_saved", deleted.message, deleted.externalText);
        default:
          return assertNever(deleted);
      }
    }
    default:
      return assertNever(kept);
  }
}

export async function createWorkspace(
  deps: LifecycleDeps,
  input: CreateInput,
): Promise<Outcome<{ workspaceId: string }, string>> {
  const made = await makeWorkspaceRecord(deps, input);
  switch (made.kind) {
    case "success":
      break;
    case "failure":
      return failure(made.reason, made.message, made.externalText);
    case "unknown":
      return unknown(made.cause, made.message, made.externalText);
    default:
      return assertNever(made);
  }
  const started = await startWorkspace(deps, made.value.workspaceId, "first_start");
  switch (started.kind) {
    case "success":
      return success({ workspaceId: made.value.workspaceId });
    case "failure":
      return failure(started.reason, started.message, started.externalText);
    case "unknown":
      return unknown(started.cause, started.message, started.externalText);
    default:
      return assertNever(started);
  }
}
