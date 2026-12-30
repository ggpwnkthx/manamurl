import { assertNever, Bug } from "../../shared/bug";
import type { RepositoryInit } from "../../shared/link/catalog";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { newOperationId } from "../../shared/records/identifiers";
import type { StartedImages } from "../../shared/records/lifecycle-data";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { createAudit } from "../containers/audit";
import { auditRecorder } from "../containers/audit-record";
import type { ResourceLimits } from "../containers/container-spec";
import { linkKernelReport } from "../containers/kernel-report";
import type { Audit } from "../containers/startup-sequence";
import { ensureVolume } from "../containers/volumes";
import { createWorkspaceObjects } from "../containers/workspace-objects";
import { discoveryDataOf } from "../data-model/label-data";
import { workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import { readAuthor } from "../git-flow/author";
import { updateRepositoryVolume } from "../git-flow/repository-volume";
import { startNestedEngine } from "../nested-engine/start-engine";
import { requestChange } from "../transport/workspace-link";
import { type AgentCommands, runAgentStep } from "./agent-start";
import { giveOwner } from "./owner-place";
import { replaceContainers } from "./read-before-start";
import { runSetupCommand } from "./setup-command";
import { networkInputOf, type StartContext, type StartStep } from "./start";
import type { StartImages } from "./start-images";

function numberLimit(value: unknown): number | undefined {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "object" && value !== null && "found" in value && "item" in value) {
    const entry = value as { found: unknown; item: unknown };
    if (entry.found === true && typeof entry.item === "number") {
      return entry.item;
    }
  }
  return undefined;
}

function limitsOf(settings: Readonly<Record<string, unknown>>): ResourceLimits {
  const processes = typeof settings.pids === "number" ? settings.pids : 4096;
  const memoryMiB = numberLimit(settings.memoryMb);
  const processors = numberLimit(settings.cpus);
  return {
    processes,
    ...(memoryMiB === undefined ? {} : { memoryMiB }),
    ...(processors === undefined ? {} : { processors }),
  };
}

async function saveImages(context: StartContext, images: StartedImages): Promise<Outcome<true>> {
  const result = await context.deps.store.transact<string>((tx) => {
    const stored = tx.get(workspaceKind, [context.workspaceId]);
    if (!stored.found) {
      return failure("absent", `There is no workspace ${context.workspaceId}.`);
    }
    const lifecycle = stored.item.lifecycle;
    if (lifecycle === undefined) {
      throw new Bug(`The workspace ${context.workspaceId} has no lifecycle data.`);
    }
    tx.put(workspaceKind, {
      ...stored.item,
      lifecycle: {
        ...lifecycle,
        images: {
          workspace: images.workspace,
          helper: images.helper,
          ...(images.engine === undefined ? {} : { engine: images.engine }),
        },
      },
    });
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

async function runImages(images: StartImages, context: StartContext): Promise<Outcome<true>> {
  const result = await images(context);
  switch (result.kind) {
    case "success":
      return await saveImages(context, result.value);
    case "failure":
      return result;
    case "unknown":
      return result;
    default:
      return assertNever(result);
  }
}

async function runRepository(context: StartContext): Promise<Outcome<true>> {
  const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${context.workspaceId}.`);
  }
  const record = stored.item;
  const storedProject = context.deps.projects.get(record.projectId);
  if (!storedProject.found) {
    return failure("project_absent", `There is no project ${record.projectId}.`);
  }
  const images = record.lifecycle?.images;
  if (images === undefined) {
    throw new Bug(`The workspace ${context.workspaceId} has no images before the repository step.`);
  }
  const result = await updateRepositoryVolume(context.deps, {
    projectId: record.projectId,
    host: context.host,
    helperImage: images.helper,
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

async function giveWorkspaceOwner(
  context: StartContext,
  record: WorkspaceRecord,
): Promise<Outcome<true>> {
  const names = workspaceNames(context.workspaceId);
  const ensured = await ensureVolume(
    context.host.engine,
    names.ownerVolume,
    workspaceLabels({ workspaceId: context.workspaceId, projectId: record.projectId }),
  );
  switch (ensured.kind) {
    case "success":
      break;
    case "failure":
      return failure(ensured.reason, ensured.message, ensured.externalText);
    case "unknown":
      return unknown(ensured.cause, ensured.message, ensured.externalText);
    default:
      return assertNever(ensured);
  }
  const given = await giveOwner(context.deps, context.workspaceId);
  switch (given.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(given.reason, given.message, given.externalText);
    case "unknown":
      return unknown(given.cause, given.message, given.externalText);
    default:
      return assertNever(given);
  }
}

async function runContainers(context: StartContext): Promise<Outcome<true>> {
  const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${context.workspaceId}.`);
  }
  const record = stored.item;
  const storedProject = context.deps.projects.get(record.projectId);
  if (!storedProject.found) {
    return failure("project_absent", `There is no project ${record.projectId}.`);
  }
  const images = record.lifecycle?.images;
  if (images === undefined) {
    throw new Bug(`The workspace ${context.workspaceId} has no images before the containers step.`);
  }
  const network = networkInputOf(context.deps, record);
  switch (network.kind) {
    case "success":
      break;
    case "failure":
      return failure(network.reason, network.message, network.externalText);
    case "unknown":
      return unknown(network.cause, network.message, network.externalText);
    default:
      return assertNever(network);
  }
  if (context.keep && context.before.main === "running") {
    const names = workspaceNames(context.workspaceId);
    context.hello = context.before.hello;
    context.targets =
      network.value.mode === "open"
        ? [{ name: names.main, role: "workspace" }]
        : [
            { name: names.main, role: "workspace" },
            { name: names.gate, role: "egress" },
          ];
    return success(true);
  }
  if (record.agentStartMark === "none") {
    const gave = await giveWorkspaceOwner(context, record);
    switch (gave.kind) {
      case "success":
        break;
      case "failure":
        return failure(gave.reason, gave.message, gave.externalText);
      case "unknown":
        return unknown(gave.cause, gave.message, gave.externalText);
      default:
        return assertNever(gave);
    }
  }
  context.deps.links.close(context.workspaceId);
  const replaced = await replaceContainers(context.host.engine, context.workspaceId, {
    reason: "start",
    before: context.before,
  });
  switch (replaced.kind) {
    case "success":
      break;
    case "failure":
      return failure(replaced.reason, replaced.message, replaced.externalText);
    case "unknown":
      return unknown(replaced.cause, replaced.message, replaced.externalText);
    default:
      return assertNever(replaced);
  }
  const created = await createWorkspaceObjects(context.host.engine, context.deps.ids, {
    workspaceId: context.workspaceId,
    projectId: record.projectId,
    images: { workspace: images.workspace, helper: images.helper },
    discovery: discoveryDataOf({ id: record.id, record }, storedProject.item),
    limits: limitsOf(record.startSettings),
    network: network.value,
    nestedEngine: record.startSettings.nested === true,
  });
  switch (created.kind) {
    case "success":
      context.targets = created.value.targets;
      break;
    case "failure":
      return failure(created.reason, created.message, created.externalText);
    case "unknown":
      return unknown(created.cause, created.message, created.externalText);
    default:
      return assertNever(created);
  }
  const connected = await context.deps.links.connect(context.workspaceId);
  switch (connected.kind) {
    case "success":
      context.hello = connected.value;
      return success(true);
    case "failure":
      return failure(connected.reason, connected.message, connected.externalText);
    case "unknown":
      return unknown(connected.cause, connected.message, connected.externalText);
    default:
      return assertNever(connected);
  }
}

function auditFor(context: StartContext, given?: Audit): Outcome<Audit, string> {
  if (given !== undefined) {
    return success(given);
  }
  const link = context.deps.links.get(context.workspaceId);
  if (!link.found) {
    return failure("absent", `There is no link for workspace ${context.workspaceId}.`);
  }
  return success(
    createAudit({
      engine: context.host.engine,
      kernelReport: linkKernelReport(link.item),
      clock: context.deps.clock,
      record: auditRecorder(context.deps.store, context.workspaceId),
    }),
  );
}

async function runAudit(context: StartContext, given?: Audit): Promise<Outcome<true>> {
  const audit = auditFor(context, given);
  switch (audit.kind) {
    case "success":
      return await audit.value(context.targets);
    case "failure":
      return failure(audit.reason, audit.message, audit.externalText);
    case "unknown":
      return unknown(audit.cause, audit.message, audit.externalText);
    default:
      return assertNever(audit);
  }
}

async function runCheckout(context: StartContext): Promise<Outcome<true>> {
  const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${context.workspaceId}.`);
  }
  const record = stored.item;
  const storedProject = context.deps.projects.get(record.projectId);
  if (!storedProject.found) {
    return failure("project_absent", `There is no project ${record.projectId}.`);
  }
  const mainBranch = storedProject.item.settings.mainBranch;
  if (typeof mainBranch !== "string") {
    throw new Bug(`The project ${record.projectId} has no main branch.`);
  }
  const link = context.deps.links.get(context.workspaceId);
  if (!link.found) {
    return failure("absent", `There is no link for workspace ${context.workspaceId}.`);
  }
  const author = await readAuthor(context.deps.clock);
  if (author.authorName === undefined || author.authorEmail === undefined) {
    context.deps.logger.log({
      level: "warn",
      event: "workspace.git_author_absent",
      code: "git-author-absent",
      cause: "The git configuration has no name or no address.",
      message:
        "The git configuration has no name or no address. Commits of the workspace need one.",
    });
  }
  const params: RepositoryInit = {
    branch: record.branch,
    base: record.baseCommit,
    mainBranch,
    ...(author.authorName === undefined ? {} : { authorName: author.authorName }),
    ...(author.authorEmail === undefined ? {} : { authorEmail: author.authorEmail }),
  };
  const operation = newOperationId(context.deps.ids, context.deps.clock);
  const result = await requestChange(link.item, "repo.init", params, operation);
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

async function runNestedEngine(context: StartContext, given?: Audit): Promise<Outcome<true>> {
  const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${context.workspaceId}.`);
  }
  if (stored.item.startSettings.nested !== true) {
    return success(true);
  }
  const audit = auditFor(context, given);
  switch (audit.kind) {
    case "success":
      return await startNestedEngine(context, audit.value);
    case "failure":
      return failure(audit.reason, audit.message, audit.externalText);
    case "unknown":
      return unknown(audit.cause, audit.message, audit.externalText);
    default:
      return assertNever(audit);
  }
}

export function makeStartSteps(
  images: StartImages,
  agent: AgentCommands,
  givenAudit?: Audit,
): StartStep[] {
  return [
    {
      name: "images",
      run: async (context: StartContext): Promise<Outcome<true>> =>
        await runImages(images, context),
    },
    {
      name: "repository",
      run: async (context: StartContext): Promise<Outcome<true>> => await runRepository(context),
    },
    {
      name: "containers",
      run: async (context: StartContext): Promise<Outcome<true>> => await runContainers(context),
    },
    {
      name: "audit",
      run: async (context: StartContext): Promise<Outcome<true>> =>
        await runAudit(context, givenAudit),
    },
    {
      name: "checkout",
      run: async (context: StartContext): Promise<Outcome<true>> => await runCheckout(context),
    },
    {
      name: "nested_engine",
      run: async (context: StartContext): Promise<Outcome<true>> =>
        await runNestedEngine(context, givenAudit),
    },
    {
      name: "setup",
      run: async (context: StartContext): Promise<Outcome<true>> => await runSetupCommand(context),
    },
    {
      name: "agent",
      run: async (context: StartContext): Promise<Outcome<true>> =>
        await runAgentStep(context, agent),
    },
  ];
}
