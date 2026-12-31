import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { repositoryVolumeName, workspaceNames } from "../../src/controller/data-model/object-names";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { changeEngine, readEngine } from "../../src/controller/engine-results/engine";
import type { EngineObject } from "../../src/controller/engine-results/objects";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { checkHost } from "../../src/controller/hosts/host-check";
import { openHostRecords } from "../../src/controller/hosts/host-records";
import type { EnginePrograms } from "../../src/controller/hosts/select-engine";
import { createImageBuilder } from "../../src/controller/images/image-builder";
import { ensureWorkspaceImages } from "../../src/controller/images/image-set";
import { productPrograms } from "../../src/controller/images/workspace-image";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { connectLifecycle } from "../../src/controller/lifecycle/host-events";
import { startWorkspace } from "../../src/controller/lifecycle/start";
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { ownerReadingsOf, readWorkspaceViews } from "../../src/controller/lifecycle/workspace-view";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import type { Outcome } from "../../src/shared/outcome";
import { success } from "../../src/shared/outcome";
import { workspaceKind } from "../../src/shared/records/projects";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";
import { targetBuildSettings } from "../../src/testing/target-images";

async function waitFor(condition: () => boolean, timeoutMs: number, what: string): Promise<void> {
  const deadline = systemClock.now() + timeoutMs;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error(`${what} did not happen in ${timeoutMs} ms`);
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

async function removeOne(
  engine: Parameters<typeof removeObject>[0],
  object: EngineObject,
): Promise<string | undefined> {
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

async function removeWorkspaceObjects(
  engine: Parameters<typeof removeObject>[0],
  workspaceId: string,
  projectId: string | undefined,
): Promise<string[]> {
  const names = workspaceNames(workspaceId);
  const objects: EngineObject[] = [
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
  if (projectId !== undefined) {
    objects.push({ kind: "volume", name: repositoryVolumeName(projectId) });
  }
  const failures: string[] = [];
  for (const object of objects) {
    const failure = await removeOne(engine, object);
    if (failure !== undefined) {
      failures.push(failure);
    }
  }
  return failures;
}

async function hostCheckOnce(controller: Controller, target: E2eTarget) {
  const records = openHostRecords(controller.store, controller.ids);
  const events = connectLifecycle(controller.lifecycle);
  try {
    const status = await checkHost(
      {
        records,
        clock: controller.clock,
        reconcile: events.reconcile,
        starts: () => ({ inProgress: 0, failedInLastHour: 0 }),
      },
      "local",
      target.engine,
      controller.hosts.status("local"),
    );
    await events.settled();
    return status;
  } finally {
    events.stop();
  }
}

forEachTarget("reconcile", (target) => {
  let controller: Controller | undefined;
  let directory: string | undefined;
  let repositoryPath: string | undefined;
  let projectId: string | undefined;
  let workspace: Outcome<{ workspaceId: string }, string> | undefined;
  const workspaceIds = new Set<string>();
  const imagesToRemove: string[] = [];
  const taskPrompt = "Reconcile the demo workspace";
  const agent: AgentCommands = {
    first: (text) => ["/home/agent/test-agent.sh", text],
    resume: () => ["/home/agent/test-agent.sh", "--continue"],
    env: {},
    promptRoute: "argument",
  };

  beforeAll(async () => {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      throw new Error(`the processor ${process.arch} has no container program`);
    }
    const code = await buildContainerProgram(process.arch);
    if (code !== 0) {
      throw new Error("the container program did not build");
    }
    directory = await mkdtemp(join(tmpdir(), "manamurl-reconcile-e2e-"));
    const home = join(directory, "home");
    await mkdir(home, { recursive: true });
    const made = await makeGitRepository({ "README.md": "Reconcile test\n" });
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    repositoryPath = made.value.path;
    const images = await ensureWorkspaceImages(createImageBuilder(), {
      hostId: target.name,
      engine: target.engine,
      settings: targetBuildSettings(target),
      programs: productPrograms(),
      onProgress: () => {},
    });
    if (images.kind !== "success") {
      throw new Error(images.message);
    }
    for (const type of images.value.built) {
      const name =
        type === "base"
          ? images.value.base
          : type === "helper"
            ? images.value.helper
            : images.value.workspace;
      imagesToRemove.push(name);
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
    const added = await running.projects.add({ kind: "person" }, { source: repositoryPath });
    if (added.kind !== "success") {
      throw new Error(added.message);
    }
    projectId = added.value.id;
    const script = readFileSync(join(import.meta.dir, "../../src/testing/test-agent.sh"), "utf8");
    const setup = `cat > /home/agent/test-agent.sh <<'MANAMURL_TEST_AGENT_SCRIPT'\n${script}\nMANAMURL_TEST_AGENT_SCRIPT\nchmod 0755 /home/agent/test-agent.sh`;
    const configured = await running.projects.set({ kind: "person" }, projectId, { setup });
    if (configured.kind !== "success") {
      throw new Error(configured.message);
    }
    workspace = await createWorkspace(running.lifecycle, {
      projectId,
      hostId: "local",
      name: "demo",
      taskPrompt,
    });
    if (workspace.kind === "success") {
      workspaceIds.add(workspace.value.workspaceId);
    }
  });

  test("LFC-48: a killed main container continues on a real engine", async () => {
    const current = controller;
    const made = workspace;
    expect(current).toBeDefined();
    expect(made).toBeDefined();
    if (current === undefined || made === undefined) {
      return;
    }
    if (made.kind !== "success") {
      throw new Error(made.kind === "failure" ? made.message : `${made.cause}: ${made.message}`);
    }
    const id = made.value.workspaceId;
    const names = workspaceNames(id);
    const killed = await changeEngine(target.engine, { args: ["kill", names.main] });
    expect(killed.kind).toBe("success");
    await hostCheckOnce(current, target);
    const stopped = current.store.get(workspaceKind, [id]);
    expect(stopped.found).toBe(true);
    if (stopped.found) {
      expect(stopped.item.state).toBe("stopped");
    }

    const started = await changeEngine(target.engine, { args: ["start", names.main] });
    expect(started.kind).toBe("success");
    await hostCheckOnce(current, target);
    const record = current.store.get(workspaceKind, [id]);
    expect(record.found).toBe(true);
    if (record.found) {
      expect(record.item.state).toBe("running");
    }
    const log = await readEngine(target.engine, {
      args: ["exec", names.main, "cat", "/home/agent/test-agent.log"],
    });
    expect(log.kind).toBe("success");
    if (log.kind === "success" && log.value.found) {
      expect(log.value.item.exitCode).toBe(0);
      const lines = new TextDecoder()
        .decode(log.value.item.stdout)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      expect(lines.at(-1)).toBe("--continue");
    }
  });

  test("LFC-49: a stopped workspace that a person starts with the engine", async () => {
    const current = controller;
    const made = workspace;
    expect(current).toBeDefined();
    expect(made).toBeDefined();
    if (current === undefined || made === undefined) {
      return;
    }
    if (made.kind !== "success") {
      throw new Error(made.kind === "failure" ? made.message : `${made.cause}: ${made.message}`);
    }
    const id = made.value.workspaceId;
    const names = workspaceNames(id);
    const stopped = await stopWorkspace(current.lifecycle, id);
    expect(stopped).toEqual(success({ state: "stopped" }));

    const started = await changeEngine(target.engine, { args: ["start", names.main] });
    expect(started.kind).toBe("success");
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (attempt > 0) {
        await new Promise<void>((resolve) => {
          systemClock.after(1000, () => resolve());
        });
      }
      await hostCheckOnce(current, target);
      const checked = await inspectObject(target.engine, { kind: "container", name: names.main });
      if (checked.kind !== "success") {
        throw new Error(checked.message);
      }
      if (!checked.value.found || !checked.value.item.running) {
        break;
      }
    }

    const record = current.store.get(workspaceKind, [id]);
    expect(record.found).toBe(true);
    if (record.found) {
      expect(record.item.state).toBe("stopped");
    }
    const inspected = await inspectObject(target.engine, { kind: "container", name: names.main });
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success" && inspected.value.found) {
      expect(inspected.value.item.running).toBe(false);
    }
  });

  test("HST-45: a container that ended outside Manamurl shows stopped", async () => {
    const current = controller;
    const made = workspace;
    expect(current).toBeDefined();
    expect(made).toBeDefined();
    if (current === undefined || made === undefined) {
      return;
    }
    if (made.kind !== "success") {
      throw new Error(made.kind === "failure" ? made.message : `${made.cause}: ${made.message}`);
    }
    const id = made.value.workspaceId;
    const names = workspaceNames(id);
    const started = await startWorkspace(current.lifecycle, id, "other_start");
    expect(started).toEqual(success({ state: "running" }));

    const killed = await changeEngine(target.engine, { args: ["kill", names.main] });
    expect(killed.kind).toBe("success");
    const status = await hostCheckOnce(current, target);
    const views = readWorkspaceViews(
      current.lifecycle,
      new Map([
        ["local", { containers: status.containers, lastAnswerAt: status.lastGoodCheck ?? null }],
      ]),
      ownerReadingsOf(current.lifecycle),
    );
    const view = views.find((entry) => entry.workspaceId === id);
    expect(view).toBeDefined();
    expect(view?.shown.state).toBe("stopped");
    expect(view?.mainEnd?.exitCode).toBe(137);
    const record = current.store.get(workspaceKind, [id]);
    expect(record.found).toBe(true);
    if (record.found) {
      expect(record.item.state).toBe("stopped");
    }
  });

  afterAll(async () => {
    const current = controller;
    const ids = new Set(workspaceIds);
    if (current !== undefined) {
      for (const stored of current.store.list(workspaceKind)) {
        ids.add(stored.value.id);
      }
      await current.stop();
    }
    const failures: string[] = [];
    for (const id of ids) {
      for (const failure of await removeWorkspaceObjects(target.engine, id, projectId)) {
        failures.push(failure);
      }
    }
    for (const name of imagesToRemove) {
      const removed = await removeObject(target.engine, { kind: "image", name });
      if (removed.kind === "failure" || removed.kind === "unknown") {
        const inspected = await inspectObject(target.engine, { kind: "image", name });
        if (!(inspected.kind === "success" && !inspected.value.found)) {
          failures.push(`image ${name}: ${removed.message}`);
        }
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
