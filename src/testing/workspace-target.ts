import { buildContainerProgram } from "../../scripts/build";
import { type AuditResult, createAudit } from "../controller/containers/audit";
import { renderCreateArgs } from "../controller/containers/container-spec";
import { createContainer, startContainer } from "../controller/containers/create-container";
import {
  type HostEngine,
  hostEngineFacts,
  openHostEngine,
  type ProgramResult,
} from "../controller/containers/host-engine";
import { linkKernelReport } from "../controller/containers/kernel-report";
import { mainContainerSpec } from "../controller/containers/main-container";
import { profileFor } from "../controller/containers/seccomp-profile";
import {
  type Audit,
  type AuditTarget,
  runStartup,
} from "../controller/containers/startup-sequence";
import { ensureVolume } from "../controller/containers/volumes";
import {
  createWorkspaceObjects,
  removeWorkspaceContainers,
} from "../controller/containers/workspace-objects";
import {
  configLabel,
  repositoryLabels,
  workspaceLabels,
} from "../controller/data-model/object-labels";
import { repositoryVolumeName, workspaceNames } from "../controller/data-model/object-names";
import { readEngineFacts } from "../controller/hosts/engine-facts";
import { readSystemFacts } from "../controller/hosts/system-facts";
import { containerPrograms } from "../controller/images/container-programs";
import { createImageBuilder } from "../controller/images/image-builder";
import { ensureWorkspaceImages } from "../controller/images/image-set";
import type { ManamurlFiles } from "../controller/images/workspace-image";
import type { WorkspaceNetworkInput } from "../controller/network-access/workspace-access";
import { writeOwnership } from "../controller/store/ownership-record";
import { type WorkspaceLink, workspaceLink } from "../controller/transport/workspace-link";
import { assertNever, Bug } from "../shared/bug";
import { systemClock } from "../shared/clock";
import { systemIdSource } from "../shared/id-source";
import { type Outcome, success } from "../shared/outcome";
import type { E2eTarget } from "./e2e-target";
import { targetBuildSettings } from "./target-images";

export type TestChange = {
  remove?: string[];
  add?: string[];
  profile?: string;
  id?: string;
  projectId?: string;
  displayName?: string;
  network?: WorkspaceNetworkInput;
  nestedEngine?: boolean;
};

export type TestWorkspace = {
  engine: HostEngine;
  id: string;
  name: string;
  controllerId: string;
  images: { workspace: string; helper: string };
  volumes: { code: string; home: string };
  targets: AuditTarget[];
  exec(argv: string[], user?: string): Promise<ProgramResult>;
  replace(): Promise<void>;
  cleanup(): Promise<void>;
};

export type StartedWorkspace = {
  result: Outcome<true, string>;
  stages: string[];
  audits: AuditResult[];
  workspace: TestWorkspace;
  link: WorkspaceLink;
};

const TEST_CONTROLLER_NAME = "test workspace controller";
const imageBuilder = createImageBuilder();
const imagesByTarget = new Map<string, Promise<{ workspace: string; helper: string }>>();
let containerProgramsPromise: Promise<ManamurlFiles> | undefined;
let workspaceCounter = 0;

function testContainerPrograms(): Promise<ManamurlFiles> {
  if (containerProgramsPromise === undefined) {
    containerProgramsPromise = (async () => {
      if (process.arch !== "x64" && process.arch !== "arm64") {
        throw new Bug(`the processor ${process.arch} has no container program`);
      }
      const code = await buildContainerProgram(process.arch);
      if (code !== 0) {
        throw new Error("the container program did not build");
      }
      const result = await containerPrograms("dist/manamurl-container");
      if (result.kind !== "success") {
        throw new Error(result.message);
      }
      return result.value;
    })();
  }
  return containerProgramsPromise;
}

export async function testImages(
  target: E2eTarget,
): Promise<{ workspace: string; helper: string }> {
  const existing = imagesByTarget.get(target.name);
  if (existing !== undefined) {
    return await existing;
  }
  const promised = (async () => {
    const programs = await testContainerPrograms();
    const result = await ensureWorkspaceImages(imageBuilder, {
      hostId: target.name,
      engine: target.engine,
      settings: targetBuildSettings(target),
      programs,
      onProgress: () => {},
    });
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    return { workspace: result.value.workspace, helper: result.value.helper };
  })();
  imagesByTarget.set(target.name, promised);
  return await promised;
}

function applyChange(
  createArgs: readonly string[],
  image: string,
  change: TestChange | undefined,
): string[] {
  const args = [...createArgs];
  for (const text of change?.remove ?? []) {
    const space = text.indexOf(" ");
    if (space !== -1) {
      const option = text.slice(0, space);
      const value = text.slice(space + 1);
      const index = args.findIndex(
        (arg, position) => arg === option && args[position + 1] === value,
      );
      if (index === -1) {
        throw new Error(`option not found: ${text}`);
      }
      args.splice(index, 2);
      continue;
    }
    const index = args.indexOf(text);
    if (index === -1) {
      throw new Error(`option not found: ${text}`);
    }
    if (text === "--cap-drop") {
      const next = args[index + 1];
      if (next !== undefined && !next.startsWith("--") && next !== image) {
        args.splice(index, 2);
      } else {
        args.splice(index, 1);
      }
    } else if (text === "--security-opt") {
      const next = args[index + 1];
      args.splice(index, next === undefined ? 1 : 2);
    } else {
      args.splice(index, 1);
    }
  }
  const added = change?.add;
  if (added !== undefined && added.length > 0) {
    args.splice(1, 0, ...added);
  }
  return args;
}

async function openEngine(target: E2eTarget): Promise<HostEngine> {
  const engineFacts = await readEngineFacts(target.engine);
  if (engineFacts.kind !== "success") {
    throw new Error(engineFacts.message);
  }
  const systemFacts = await readSystemFacts(target.engine.route, target.engine.clock);
  if (systemFacts.kind !== "success") {
    throw new Error(systemFacts.message);
  }
  const facts = hostEngineFacts(engineFacts.value, systemFacts.value);
  if (facts.kind !== "success") {
    throw new Error(facts.message);
  }
  return openHostEngine(target.engine, facts.value);
}

async function removeContainer(engine: HostEngine, name: string): Promise<void> {
  const result = await engine.change(["rm", "--force", name]);
  switch (result.kind) {
    case "success":
      return;
    case "failure":
      if (result.reason === "absent") {
        return;
      }
      throw new Error(result.message);
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

async function removeNetwork(engine: HostEngine, name: string): Promise<void> {
  const result = await engine.change(["network", "rm", name]);
  switch (result.kind) {
    case "success":
      return;
    case "failure":
      if (result.reason === "absent") {
        return;
      }
      throw new Error(result.message);
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

async function removeVolume(
  engine: HostEngine,
  name: string,
  ignored: readonly string[] = [],
): Promise<void> {
  const result = await engine.change(["volume", "rm", name]);
  switch (result.kind) {
    case "success":
      return;
    case "failure":
      if (result.reason === "absent" || ignored.includes(result.reason)) {
        return;
      }
      throw new Error(result.message);
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

export async function makeTestWorkspace(
  target: E2eTarget,
  change?: TestChange,
): Promise<TestWorkspace> {
  const engine = await openEngine(target);
  const images = await testImages(target);
  workspaceCounter += 1;
  const id = change?.id ?? `${target.runId}${String(workspaceCounter).padStart(4, "0")}`;
  const controllerId = systemIdSource.randomId(32);
  const projectId = change?.projectId ?? `${target.runId}aaaa`;
  const displayName = change?.displayName ?? "test-workspace";
  const names = workspaceNames(id);
  const name = names.main;
  const volumes = { code: names.codeVolume, home: names.homeVolume };
  const ownerVolume = names.ownerVolume;
  const repositoryVolume = repositoryVolumeName(projectId);
  const volumeLabels = workspaceLabels({ workspaceId: id, projectId });
  const discovery = {
    workspaceId: id,
    workspaceName: displayName,
    branch: "main",
    baseCommit: "0000000000000000000000000000000000000000",
    harness: "test",
    projectId,
    projectName: "test-project",
    source: "https://example.invalid/repo",
  };
  const limits = { processes: 512, memoryMiB: 1024, processors: 1.5 };
  const nestedEngine = change?.nestedEngine ?? false;
  const network: WorkspaceNetworkInput = change?.network ?? {
    mode: "public",
    rules: { mode: "public" },
  };
  const useObjects =
    change?.remove === undefined && change?.add === undefined && change?.profile === undefined;
  const makesGate = useObjects && network.mode !== "open";
  let targets: AuditTarget[] = [];

  const ensuredOwnerVolume = await ensureVolume(engine, ownerVolume, volumeLabels);
  switch (ensuredOwnerVolume.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      throw new Error(ensuredOwnerVolume.message);
    default:
      return assertNever(ensuredOwnerVolume);
  }
  const written = await writeOwnership(
    {
      engine,
      ids: systemIdSource,
      helperImage: images.helper,
      workspaceId: id,
      projectId,
    },
    {
      controllerId,
      controllerName: TEST_CONTROLLER_NAME,
      changedAt: target.engine.clock.now(),
    },
    "absent",
  );
  switch (written.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      throw new Error(written.message);
    default:
      return assertNever(written);
  }

  const create = async (): Promise<void> => {
    if (useObjects) {
      const created = await createWorkspaceObjects(engine, systemIdSource, {
        workspaceId: id,
        projectId,
        images,
        discovery,
        limits,
        network,
        nestedEngine,
      });
      if (created.kind !== "success") {
        throw new Error(created.message);
      }
      targets = created.value.targets;
      return;
    }
    const volumeRequests = [
      { name: volumes.code, labels: volumeLabels },
      { name: volumes.home, labels: volumeLabels },
      { name: ownerVolume, labels: volumeLabels },
      { name: repositoryVolume, labels: repositoryLabels(projectId) },
    ];
    for (const request of volumeRequests) {
      const ensured = await ensureVolume(engine, request.name, request.labels);
      switch (ensured.kind) {
        case "success":
          break;
        case "failure":
        case "unknown":
          throw new Error(ensured.message);
        default:
          return assertNever(ensured);
      }
    }
    const config = configLabel(discovery);
    if (config.kind !== "success") {
      throw new Error(config.message);
    }
    const spec = mainContainerSpec({
      workspaceId: id,
      projectId,
      image: images.workspace,
      limits,
      configLabel: config.value,
      network: { kind: "none" },
      env: {},
      nestedEngine,
    });
    if (change === undefined) {
      const created = await createContainer(engine, spec);
      if (created.kind !== "success") {
        throw new Error(created.message);
      }
    } else {
      const rendered = renderCreateArgs(spec, engine.facts);
      if (rendered.kind !== "success") {
        throw new Error(rendered.message);
      }
      const profile = profileFor(spec.role, engine.facts.architecture);
      if (profile.kind !== "success") {
        throw new Error(profile.message);
      }
      const createArgs = applyChange(rendered.value, images.workspace, change);
      const stdin = change.profile ?? JSON.stringify(profile.value);
      const created = await engine.change(createArgs, stdin);
      if (created.kind !== "success") {
        throw new Error(created.message);
      }
    }
    const started = await startContainer(engine, name);
    if (started.kind !== "success") {
      throw new Error(started.message);
    }
    targets = [{ name, role: "workspace" }];
  };

  await create();
  return {
    engine,
    id,
    name,
    controllerId,
    images,
    volumes,
    targets,
    async exec(argv: string[], user?: string): Promise<ProgramResult> {
      const result = await engine.run(["exec", "--user", user ?? "59000:59000", name, ...argv]);
      switch (result.kind) {
        case "success":
          return result.value;
        case "failure":
        case "unknown":
          throw new Error(result.message);
        default:
          return assertNever(result);
      }
    },
    async replace(): Promise<void> {
      const removed = await removeWorkspaceContainers(engine, id);
      if (removed.kind !== "success") {
        throw new Error(removed.message);
      }
      await create();
    },
    async cleanup(): Promise<void> {
      await removeContainer(engine, name);
      if (makesGate) {
        await removeContainer(engine, names.gate);
      }
      if (useObjects) {
        await removeNetwork(engine, names.network);
      }
      await removeVolume(engine, volumes.code);
      await removeVolume(engine, volumes.home);
      await removeVolume(engine, ownerVolume);
      await removeVolume(engine, repositoryVolume, ["object_in_use"]);
    },
  };
}

export type TestWorkspaceLinkDeps = Omit<Parameters<typeof workspaceLink>[3], "controllerId">;

export function testWorkspaceLink(
  workspace: TestWorkspace,
  deps: TestWorkspaceLinkDeps,
): WorkspaceLink {
  return workspaceLink(workspace.engine, workspace.name, workspace.id, {
    ...deps,
    controllerId: workspace.controllerId,
  });
}

export async function startTestWorkspace(
  target: E2eTarget,
  change?: TestChange,
  afterCreate?: (workspace: TestWorkspace) => Promise<void>,
): Promise<StartedWorkspace> {
  const stages: string[] = [];
  const audits: AuditResult[] = [];
  let workspace: TestWorkspace | undefined;
  let link: WorkspaceLink | undefined;
  let audit: Audit | undefined;

  const result = await runStartup({
    create: async () => {
      const created = await makeTestWorkspace(target, change);
      workspace = created;
      if (afterCreate !== undefined) {
        await afterCreate(created);
      }
      const workspaceLink_ = testWorkspaceLink(created, { clock: systemClock });
      link = workspaceLink_;
      const cleanup = created.cleanup;
      created.cleanup = async () => {
        workspaceLink_.close();
        await cleanup();
      };
      workspaceLink_.start();
      audit = createAudit({
        engine: created.engine,
        kernelReport: linkKernelReport(workspaceLink_),
        clock: systemClock,
        record: async (auditResult) => {
          audits.push(auditResult);
          return success(true);
        },
      });
      return success(created.targets);
    },
    audit: async (targets) => {
      if (audit === undefined) {
        throw new Bug("the audit runs before the workspace exists");
      }
      return await audit(targets);
    },
    checkout: async () => {
      stages.push("checkout");
      return success(true);
    },
    startAgent: async () => {
      stages.push("agent");
      return success(true);
    },
  });

  if (workspace === undefined) {
    throw new Bug("the workspace was not created");
  }
  if (link === undefined) {
    throw new Bug("the workspace link was not created");
  }
  return { result, stages, audits, workspace, link };
}
