import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { repositoryVolumeName, workspaceNames } from "../../src/controller/data-model/object-names";
import { removeObject } from "../../src/controller/engine-results/end-object";
import {
  changeEngine,
  type EngineAccess,
  readEngine,
} from "../../src/controller/engine-results/engine";
import type { EngineObject } from "../../src/controller/engine-results/objects";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { localAccess } from "../../src/controller/hosts/host-service";
import type { EnginePrograms } from "../../src/controller/hosts/select-engine";
import { type BuildSettings, baseImageDefinition } from "../../src/controller/images/base-image";
import { containerPrograms } from "../../src/controller/images/container-programs";
import { createImageBuilder } from "../../src/controller/images/image-builder";
import { imageName } from "../../src/controller/images/image-name";
import { PINS } from "../../src/controller/images/pins";
import {
  helperImageDefinition,
  type ManamurlFiles,
  workspaceImageDefinition,
} from "../../src/controller/images/workspace-image";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { openLifecycle } from "../../src/controller/lifecycle/open-lifecycle";
import { restartWorkspace } from "../../src/controller/lifecycle/restart";
import { type LifecycleDeps, startWorkspace } from "../../src/controller/lifecycle/start";
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { openProjectRecords } from "../../src/controller/projects/project-records";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { DEFAULT_GLOBAL_SETTINGS } from "../../src/shared/global-settings";
import { systemIdSource } from "../../src/shared/id-source";
import { type Outcome, success } from "../../src/shared/outcome";
import { workspaceKind } from "../../src/shared/records/projects";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";
import { targetBuildSettings } from "../../src/testing/target-images";

type ImageNames = { base: string; helper: string; workspace: string };

function productImageNames(programs: ManamurlFiles, settings: BuildSettings): ImageNames {
  const base = imageName(baseImageDefinition(settings, PINS));
  return {
    base,
    helper: imageName(helperImageDefinition(base, programs, settings)),
    workspace: imageName(workspaceImageDefinition(base, programs, settings)),
  };
}

function objectRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return value as Record<string, unknown>;
}

function changedVersionProgram(programs: ManamurlFiles): ManamurlFiles | undefined {
  let changed = false;
  const next = programs.map((file) => {
    if (changed || file.path !== "/opt/manamurl/version") {
      return file;
    }
    changed = true;
    const contents = new Uint8Array(file.contents);
    const last = contents.length - 1;
    if (last < 0) {
      throw new Error("the version program file is empty");
    }
    // Move the byte forward each time so every call gives a new image name.
    contents[last] = ((contents[last] ?? 0) + 1) & 0xff;
    return { ...file, contents };
  });
  return changed ? next : undefined;
}

function outcomeError(result: Exclude<Outcome<unknown, string>, { kind: "success" }>): Error {
  switch (result.kind) {
    case "failure":
    case "unknown":
      return new Error(result.message);
    default:
      return assertNever(result);
  }
}

async function waitFor(condition: () => boolean, timeoutMs: number, what: string): Promise<void> {
  const deadline = systemClock.now() + timeoutMs;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error(`${what} did not happen in ${timeoutMs} ms`);
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

async function listImageNames(engine: EngineAccess): Promise<Set<string>> {
  const result = await readEngine(engine, {
    args: ["images", "--format", "{{.Repository}}:{{.Tag}}"],
  });
  if (result.kind !== "success") {
    throw outcomeError(result);
  }
  if (!result.value.found) {
    return new Set();
  }
  const text = new TextDecoder().decode(result.value.item.stdout);
  return new Set(
    text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0),
  );
}

async function removeOne(engine: EngineAccess, object: EngineObject): Promise<string | undefined> {
  if (object.kind === "container") {
    await changeEngine(engine, { args: ["stop", "--time", "10", object.name] });
  }
  const removed = await removeObject(engine, object);
  switch (removed.kind) {
    case "success":
      return undefined;
    case "failure":
    case "unknown": {
      const inspected = await inspectObject(engine, object);
      if (inspected.kind === "success" && !inspected.value.found) {
        return undefined;
      }
      return `${object.kind} ${object.name}: ${removed.message}`;
    }
    default:
      return assertNever(removed);
  }
}

function workspaceObjects(workspaceId: string): EngineObject[] {
  const names = workspaceNames(workspaceId);
  return [
    { kind: "container", name: names.main },
    { kind: "container", name: names.gate },
    { kind: "container", name: names.newGate },
    { kind: "container", name: names.engine },
    { kind: "network", name: names.network },
    { kind: "volume", name: names.codeVolume },
    { kind: "volume", name: names.homeVolume },
    { kind: "volume", name: names.engineVolume },
    { kind: "volume", name: names.ownerVolume },
  ];
}

async function removeWorkspaceObjects(
  engine: EngineAccess,
  workspaceId: string,
): Promise<string[]> {
  const failures: string[] = [];
  for (const object of workspaceObjects(workspaceId)) {
    const failure = await removeOne(engine, object);
    if (failure !== undefined) {
      failures.push(failure);
    }
  }
  return failures;
}

async function removeWorkspaceContainers(engine: EngineAccess, workspaceId: string): Promise<void> {
  const names = workspaceNames(workspaceId);
  for (const name of [names.main, names.gate, names.newGate, names.engine]) {
    const failure = await removeOne(engine, { kind: "container", name });
    if (failure !== undefined) {
      throw new Error(failure);
    }
  }
}

async function mainContainerImage(engine: EngineAccess, workspaceId: string): Promise<string> {
  const names = workspaceNames(workspaceId);
  const inspected = await inspectObject(engine, { kind: "container", name: names.main });
  if (inspected.kind !== "success") {
    throw outcomeError(inspected);
  }
  if (!inspected.value.found) {
    throw new Error(`the engine has no container ${names.main}`);
  }
  const report = objectRecord(inspected.value.item.raw, "the container inspect report");
  const config = objectRecord(report.Config, "Config");
  const image = config.Image;
  if (typeof image !== "string") {
    throw new Error("Config.Image is not a string");
  }
  return image;
}

forEachTarget("start image", (target) => {
  let controller: Controller | undefined;
  let lifecycle: LifecycleDeps | undefined;
  let directory: string | undefined;
  let repositoryPath: string | undefined;
  let projectId: string | undefined;
  let settings: BuildSettings | undefined;
  let currentPrograms: ManamurlFiles = [];
  let currentImages: ImageNames | undefined;
  let demoId: string | undefined;
  let beforeImages = new Set<string>();
  const madeImages = new Set<string>();
  const workspaceIds = new Set<string>();
  const taskPrompt = "Start the image demo workspace";
  const agent: AgentCommands = {
    first: (text) => ["/home/agent/test-agent.sh", text],
    resume: () => ["/home/agent/test-agent.sh", "--continue"],
    env: {},
    promptRoute: "argument",
  };

  function requireController(): Controller {
    if (controller === undefined) {
      throw new Error("the controller is not started");
    }
    return controller;
  }

  function requireLifecycle(): LifecycleDeps {
    if (lifecycle === undefined) {
      throw new Error("the lifecycle is not open");
    }
    return lifecycle;
  }

  function requireProjectId(): string {
    if (projectId === undefined) {
      throw new Error("the project is not added");
    }
    return projectId;
  }

  function requireDemoId(): string {
    if (demoId === undefined) {
      throw new Error("the demo workspace is not made");
    }
    return demoId;
  }

  function requireImages(): ImageNames {
    if (currentImages === undefined) {
      throw new Error("the images are not set");
    }
    return currentImages;
  }

  function storedImagesOf(workspaceId: string): { workspace: string; helper: string } {
    const current = requireController();
    const stored = current.store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      throw new Error(`there is no workspace ${workspaceId}`);
    }
    const images = stored.item.lifecycle?.images;
    if (images === undefined) {
      throw new Error(`the workspace ${workspaceId} has no stored images`);
    }
    return images;
  }

  async function expectWorkspaceImage(workspaceId: string, expected: string): Promise<void> {
    expect(storedImagesOf(workspaceId).workspace).toBe(expected);
    expect(await mainContainerImage(target.engine, workspaceId)).toBe(expected);
  }

  async function setProject(values: Record<string, unknown>): Promise<void> {
    const current = requireController();
    const result = await current.projects.set({ kind: "person" }, requireProjectId(), values);
    if (result.kind !== "success") {
      throw outcomeError(result);
    }
  }

  function newerImage(): ImageNames {
    if (settings === undefined) {
      throw new Error("the build settings are not set");
    }
    const changed = changedVersionProgram(currentPrograms);
    if (changed === undefined) {
      throw new Error("the version program file was not found");
    }
    currentPrograms = changed;
    const images = productImageNames(currentPrograms, settings);
    currentImages = images;
    for (const name of [images.base, images.helper, images.workspace]) {
      madeImages.add(name);
    }
    return images;
  }

  beforeAll(async () => {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      throw new Error(`the processor ${process.arch} has no container program`);
    }
    const code = await buildContainerProgram(process.arch);
    if (code !== 0) {
      throw new Error("the container program did not build");
    }
    directory = await mkdtemp(join(tmpdir(), "manamurl-start-image-e2e-"));
    const home = join(directory, "home");
    await mkdir(home, { recursive: true });
    const made = await makeGitRepository({ "README.md": "Start image test\n" });
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    repositoryPath = made.value.path;
    beforeImages = await listImageNames(target.engine);
    settings = targetBuildSettings(target);
    const programsResult = await containerPrograms("dist/manamurl-container");
    if (programsResult.kind !== "success") {
      throw new Error(programsResult.message);
    }
    currentPrograms = programsResult.value;
    currentImages = productImageNames(currentPrograms, settings);
    for (const name of [currentImages.base, currentImages.helper, currentImages.workspace]) {
      madeImages.add(name);
    }
    const programs: EnginePrograms = {
      podman: { ...target.engine, kind: "podman", program: "podman" },
      docker: { ...target.engine, kind: "docker", program: "docker" },
    };
    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock: systemClock,
      ids: systemIdSource,
      programs,
      agent,
    });
    if (started.kind !== "success") {
      throw new Error(started.message);
    }
    controller = started.value;
    const running = controller;
    await waitFor(
      () => running.hosts.status("local").state === "online",
      30000,
      "the local host becoming online",
    );
    // This test opens its own lifecycle with mutable images. Stop the controller's host
    // check loop so that its own lifecycle cannot continue the start at the same time.
    running.hosts.stopChecks();
    const added = await running.projects.add({ kind: "person" }, { source: repositoryPath });
    if (added.kind !== "success") {
      throw new Error(added.message);
    }
    projectId = added.value.id;
    const script = readFileSync(join(import.meta.dir, "../../src/testing/test-agent.sh"), "utf8");
    const setup = `cat > /home/agent/test-agent.sh <<'MANAMURL_TEST_AGENT_SCRIPT'\n${script}\nMANAMURL_TEST_AGENT_SCRIPT\nchmod 0755 /home/agent/test-agent.sh`;
    await setProject({ memoryMb: 1024, newerImages: false, setup });
    // One controller has one set of locks; a second set would let its host check continue a long start.
    lifecycle = {
      ...openLifecycle(controller, {
        clock: systemClock,
        ids: systemIdSource,
        hosts: controller.hosts,
        projects: openProjectRecords(controller.store),
        refresher: controller.refresher,
        builder: createImageBuilder(),
        images: async () => {
          if (settings === undefined) {
            throw new Error("the build settings are not set");
          }
          return success({ settings, programs: currentPrograms });
        },
        accessOf: localAccess(programs, systemClock, systemIdSource),
        settings: () => ({
          settings: DEFAULT_GLOBAL_SETTINGS,
          errors: [],
          unknownNames: [],
          mayMakeWorkspace: success(true),
        }),
        agent,
      }),
      locks: controller.lifecycle.locks,
    };
  });

  test("IMG-50: a first start and a restart command get the current image", async () => {
    const deps = requireLifecycle();
    await setProject({ newerImages: false });
    const oldImages = requireImages();
    const created = await createWorkspace(deps, {
      projectId: requireProjectId(),
      hostId: "local",
      name: "demo",
      taskPrompt,
    });
    if (created.kind !== "success") {
      throw outcomeError(created);
    }
    demoId = created.value.workspaceId;
    workspaceIds.add(demoId);
    await expectWorkspaceImage(demoId, oldImages.workspace);

    const newImages = newerImage();
    expect(newImages.base).toBe(oldImages.base);
    expect(newImages.helper).not.toBe(oldImages.helper);
    expect(newImages.workspace).not.toBe(oldImages.workspace);

    const newer = await createWorkspace(deps, {
      projectId: requireProjectId(),
      hostId: "local",
      name: "newer",
      taskPrompt: "A workspace first started after the new image",
    });
    if (newer.kind !== "success") {
      throw outcomeError(newer);
    }
    const extraId = newer.value.workspaceId;
    workspaceIds.add(extraId);
    await expectWorkspaceImage(extraId, newImages.workspace);

    const restarted = await restartWorkspace(deps, demoId);
    expect(restarted).toEqual(success({ state: "running" }));
    await expectWorkspaceImage(demoId, newImages.workspace);

    const failures = await removeWorkspaceObjects(target.engine, extraId);
    if (failures.length > 0) {
      throw new Error(`the extra workspace was not removed: ${failures.join("; ")}`);
    }
    workspaceIds.delete(extraId);
  });

  test("IMG-48: a later start keeps the image with the setting off", async () => {
    const deps = requireLifecycle();
    await setProject({ newerImages: false });
    const oldImage = storedImagesOf(requireDemoId()).workspace;
    const oldImages = requireImages();
    expect(oldImages.workspace).toBe(oldImage);

    const newImages = newerImage();
    expect(newImages.base).toBe(oldImages.base);
    expect(newImages.workspace).not.toBe(oldImage);

    const stopped = await stopWorkspace(deps, requireDemoId());
    expect(stopped).toEqual(success({ state: "stopped" }));
    const started = await startWorkspace(deps, requireDemoId(), "other_start");
    expect(started).toEqual(success({ state: "running" }));
    await expectWorkspaceImage(requireDemoId(), oldImage);
    const after = await stopWorkspace(deps, requireDemoId());
    expect(after).toEqual(success({ state: "stopped" }));
  });

  test("IMG-27: a later start gets the current image with the setting on", async () => {
    const deps = requireLifecycle();
    await setProject({ newerImages: true });
    const oldImage = storedImagesOf(requireDemoId()).workspace;
    const oldImages = requireImages();

    const newImages = newerImage();
    expect(newImages.base).toBe(oldImages.base);
    expect(newImages.workspace).not.toBe(oldImage);

    const stopped = await stopWorkspace(deps, requireDemoId());
    expect(stopped).toEqual(success({ state: "stopped" }));
    const started = await startWorkspace(deps, requireDemoId(), "other_start");
    expect(started).toEqual(success({ state: "running" }));
    await expectWorkspaceImage(requireDemoId(), newImages.workspace);
    const after = await stopWorkspace(deps, requireDemoId());
    expect(after).toEqual(success({ state: "stopped" }));
  });

  test("IMG-49: a start without its image is refused", async () => {
    const deps = requireLifecycle();
    await setProject({ newerImages: false });
    const id = requireDemoId();
    const oldImage = storedImagesOf(id).workspace;

    const stopped = await stopWorkspace(deps, id);
    expect(stopped).toEqual(success({ state: "stopped" }));
    await removeWorkspaceContainers(target.engine, id);
    const removed = await changeEngine(target.engine, { args: ["image", "rm", oldImage] });
    expect(removed.kind).toBe("success");

    const started = await startWorkspace(deps, id, "other_start");
    expect(started.kind).toBe("failure");
    if (started.kind !== "failure") {
      throw new Error("the start without its image was not refused");
    }
    expect(started.reason).toBe("last_image_absent");
    expect(started.message).toContain("manamurl restart");

    const listed = await readEngine(target.engine, {
      args: ["ps", "--all", "--filter", `label=manamurl.workspace=${id}`, "--format", "{{.Names}}"],
    });
    expect(listed.kind).toBe("success");
    if (listed.kind !== "success") {
      throw outcomeError(listed);
    }
    expect(listed.value.found).toBe(true);
    if (listed.value.found) {
      expect(new TextDecoder().decode(listed.value.item.stdout).trim()).toBe("");
    }
  });

  test("PRJ-14: a restart keeps the values of the workspace", async () => {
    const deps = requireLifecycle();
    await setProject({ memoryMb: 2048 });
    const restarted = await restartWorkspace(deps, requireDemoId());
    expect(restarted).toEqual(success({ state: "running" }));

    const names = workspaceNames(requireDemoId());
    const inspected = await inspectObject(target.engine, { kind: "container", name: names.main });
    expect(inspected.kind).toBe("success");
    if (inspected.kind !== "success") {
      throw outcomeError(inspected);
    }
    expect(inspected.value.found).toBe(true);
    if (!inspected.value.found) {
      throw new Error(`the engine has no container ${names.main}`);
    }
    const report = objectRecord(inspected.value.item.raw, "the container inspect report");
    const hostConfig = objectRecord(report.HostConfig, "HostConfig");
    expect(hostConfig.Memory).toBe(1073741824);
  });

  afterAll(async () => {
    const current = controller;
    const deps = lifecycle;
    const ids = new Set(workspaceIds);
    if (current !== undefined) {
      for (const stored of current.store.list(workspaceKind)) {
        ids.add(stored.value.id);
      }
    }
    if (deps !== undefined) {
      for (const id of ids) {
        deps.links.close(id);
      }
    }
    if (current !== undefined) {
      await current.stop();
    }
    const failures: string[] = [];
    for (const id of ids) {
      for (const failure of await removeWorkspaceObjects(target.engine, id)) {
        failures.push(failure);
      }
    }
    if (projectId !== undefined) {
      const failure = await removeOne(target.engine, {
        kind: "volume",
        name: repositoryVolumeName(projectId),
      });
      if (failure !== undefined) {
        failures.push(failure);
      }
    }
    for (const name of madeImages) {
      if (beforeImages.has(name)) {
        continue;
      }
      const inspected = await inspectObject(target.engine, { kind: "image", name });
      if (inspected.kind !== "success") {
        failures.push(`image ${name}: ${inspected.message}`);
        continue;
      }
      if (!inspected.value.found) {
        continue;
      }
      const removed = await removeObject(target.engine, { kind: "image", name });
      if (removed.kind !== "success") {
        failures.push(`image ${name}: ${removed.message}`);
      }
    }
    if (repositoryPath !== undefined) {
      await rm(repositoryPath, { recursive: true, force: true });
    }
    if (directory !== undefined) {
      await rm(directory, { recursive: true, force: true });
    }
    if (failures.length > 0) {
      throw new Error(`cleanup failed: ${failures.join("; ")}`);
    }
  });
});
