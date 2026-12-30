import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import type { HostEngine } from "../../src/controller/containers/host-engine";
import { repositoryVolumeName, workspaceNames } from "../../src/controller/data-model/object-names";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { changeEngine, type EngineAccess } from "../../src/controller/engine-results/engine";
import type { EngineObject } from "../../src/controller/engine-results/objects";
import { inspectObject } from "../../src/controller/engine-results/objects";
import type { EnginePrograms } from "../../src/controller/hosts/select-engine";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import type { Outcome } from "../../src/shared/outcome";
import { workspaceKind } from "../../src/shared/records/projects";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";

async function waitFor(condition: () => boolean, timeoutMs: number, what: string): Promise<void> {
  const deadline = systemClock.now() + timeoutMs;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error(`${what} did not happen in ${timeoutMs} ms`);
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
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

async function removeWorkspaceObjects(
  engine: EngineAccess,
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

async function runInContainer(
  engine: HostEngine,
  container: string,
  argv: string[],
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const result = await engine.run(["exec", container, ...argv]);
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

forEachTarget("repository volume", (target) => {
  let controller: Controller | undefined;
  let engine: HostEngine | undefined;
  let directory: string | undefined;
  let repositoryPath: string | undefined;
  let repositoryHead: string | undefined;
  let projectId: string | undefined;
  let workspace: Outcome<{ workspaceId: string }, string> | undefined;
  const workspaceIds = new Set<string>();

  beforeAll(async () => {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      throw new Error(`the processor ${process.arch} has no container program`);
    }
    const code = await buildContainerProgram(process.arch);
    if (code !== 0) {
      throw new Error("the container program did not build");
    }
    directory = await mkdtemp(join(tmpdir(), "manamurl-repository-volume-e2e-"));
    const home = join(directory, "home");
    await mkdir(home, { recursive: true });
    const made = await makeGitRepository({ "README.md": "Repository volume test\n" });
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    repositoryPath = made.value.path;
    repositoryHead = made.value.head;
    const programs: EnginePrograms = {
      podman: { ...target.engine, kind: "podman", program: "podman" },
      docker: { ...target.engine, kind: "docker", program: "docker" },
    };
    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock: systemClock,
      ids: systemIdSource,
      programs,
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
    const host = running.lifecycle.hostOf("local");
    if (host.kind !== "success") {
      throw new Error(host.message);
    }
    engine = host.value.engine;
    const added = await running.projects.add({ kind: "person" }, { source: repositoryPath });
    if (added.kind !== "success") {
      throw new Error(added.message);
    }
    projectId = added.value.id;
    workspace = await createWorkspace(running.lifecycle, {
      projectId,
      hostId: "local",
      name: "demo",
      taskPrompt: "Start the demo workspace",
    });
    if (workspace.kind === "success") {
      workspaceIds.add(workspace.value.workspaceId);
    }
  });

  test("GIT-18: the main container cannot write to the repository volume", async () => {
    const current = controller;
    const hostEngine = engine;
    const head = repositoryHead;
    const made = workspace;
    expect(current).toBeDefined();
    expect(hostEngine).toBeDefined();
    expect(head).toBeDefined();
    expect(made).toBeDefined();
    if (
      current === undefined ||
      hostEngine === undefined ||
      head === undefined ||
      made === undefined
    ) {
      return;
    }
    if (made.kind !== "success") {
      throw new Error(made.kind === "failure" ? made.message : `${made.cause}: ${made.message}`);
    }
    const main = workspaceNames(made.value.workspaceId).main;

    const touch = await runInContainer(hostEngine, main, ["touch", "/manamurl/repo/x"]);
    expect(touch.exitCode).not.toBe(0);
    expect(touch.stderr).toContain("Read-only file system");

    const resolve = await runInContainer(hostEngine, main, [
      "git",
      "-C",
      "/manamurl/repo",
      "rev-parse",
      "refs/heads/main",
    ]);
    expect(resolve.exitCode).toBe(0);
    expect(resolve.stdout.trim()).toBe(head);

    const internal = await runInContainer(hostEngine, main, [
      "git",
      "-C",
      "/manamurl/repo",
      "for-each-ref",
      "refs/manamurl",
    ]);
    expect(internal.exitCode).toBe(0);
    expect(internal.stdout.trim()).toBe("");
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
