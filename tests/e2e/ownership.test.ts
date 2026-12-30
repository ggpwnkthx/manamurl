import { expect, test } from "bun:test";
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
import { ownIdentity } from "../../src/controller/store/controller-identity";
import {
  type OwnerPlace,
  readOwnership,
  writeOwnership,
} from "../../src/controller/store/ownership-record";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { OWNER_FILE } from "../../src/shared/ownership";
import { workspaceKind } from "../../src/shared/records/projects";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";
import { makeLinkedWorkspace } from "../../src/testing/linked-workspace";
import { testImages } from "../../src/testing/workspace-target";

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

forEachTarget("ownership", (target) => {
  test("STO-32: the agent cannot change the ownership record", async () => {
    const workspace = await makeLinkedWorkspace(target);
    try {
      const images = await testImages(target);
      const place: OwnerPlace = {
        engine: workspace.engine,
        ids: systemIdSource,
        helperImage: images.helper,
        workspaceId: workspace.workspaceId,
        projectId: `${target.runId}aaaa`,
      };
      const owner = {
        controllerId: target.runId,
        controllerName: "test controller",
        changedAt: 1_700_000_000_000,
      };
      const written = await writeOwnership(place, owner, "absent");
      expect(written.kind).toBe("success");

      const printed = await workspace.exec(["cat", OWNER_FILE]);
      expect(printed.exitCode).toBe(0);
      expect(JSON.parse(printed.stdout)).toEqual({
        version: 1,
        ...owner,
        revision: 1,
      });

      const touch = await workspace.exec(["touch", "/manamurl/owner/x"]);
      expect(touch.exitCode).not.toBe(0);
      const remove = await workspace.exec(["rm", "-f", OWNER_FILE]);
      expect(remove.exitCode).not.toBe(0);
      const overwrite = await workspace.exec(["sh", "-c", `echo changed > ${OWNER_FILE}`]);
      expect(overwrite.exitCode).not.toBe(0);

      const after = await readOwnership(place);
      expect(after.kind).toBe("success");
      if (after.kind === "success") {
        expect(after.value.found).toBe(true);
        if (after.value.found) {
          expect(after.value.item).toEqual({
            version: 1,
            ...owner,
            revision: 1,
          });
        }
      }
    } finally {
      await workspace.cleanup();
    }
  });

  test("STO-31 STO-32: a new workspace names its controller as owner", async () => {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      throw new Error(`the processor ${process.arch} has no container program`);
    }
    const code = await buildContainerProgram(process.arch);
    if (code !== 0) {
      throw new Error("the container program did not build");
    }
    const directory = await mkdtemp(join(tmpdir(), "manamurl-ownership-e2e-"));
    const home = join(directory, "home");
    const made = await makeGitRepository({ "README.md": "Ownership test\n" });
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    const repositoryPath = made.value.path;
    let controller: Controller | undefined;
    let engine: HostEngine | undefined;
    let projectId: string | undefined;
    let workspaceId: string | undefined;
    let cleanupFailures: string[] = [];
    try {
      await mkdir(home, { recursive: true });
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
      const created = await createWorkspace(running.lifecycle, {
        projectId,
        hostId: "local",
        name: "owned",
        taskPrompt: "Own the workspace",
      });
      if (created.kind !== "success") {
        throw new Error(created.message);
      }
      workspaceId = created.value.workspaceId;
      const stored = running.store.get(workspaceKind, [workspaceId]);
      if (!stored.found) {
        throw new Error(`There is no workspace ${workspaceId}.`);
      }
      const images = stored.item.lifecycle?.images;
      if (images === undefined) {
        throw new Error(`The workspace ${workspaceId} has no images.`);
      }
      const identity = ownIdentity(running.store);
      const place: OwnerPlace = {
        engine,
        ids: systemIdSource,
        helperImage: images.helper,
        workspaceId,
        projectId,
      };
      const record = await readOwnership(place);
      expect(record.kind).toBe("success");
      if (record.kind === "success") {
        expect(record.value.found).toBe(true);
        if (record.value.found) {
          expect(record.value.item.controllerId).toBe(identity.controllerId);
          expect(record.value.item.revision).toBe(1);
        }
      }
      const names = workspaceNames(workspaceId);
      const touch = await runInContainer(engine, names.main, ["touch", "/manamurl/owner/x"]);
      expect(touch.exitCode).not.toBe(0);
    } finally {
      if (controller !== undefined) {
        await controller.stop();
      }
      cleanupFailures =
        workspaceId === undefined
          ? []
          : await removeWorkspaceObjects(target.engine, workspaceId, projectId);
      await rm(repositoryPath, { recursive: true, force: true });
      await rm(directory, { recursive: true, force: true });
    }
    if (cleanupFailures.length > 0) {
      throw new Error(`cleanup failed: ${cleanupFailures.join("; ")}`);
    }
  });
});
