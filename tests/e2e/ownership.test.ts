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
import { ownerPlace } from "../../src/controller/lifecycle/owner-place";
import { ownIdentity } from "../../src/controller/store/controller-identity";
import {
  type OwnerPlace,
  readOwnership,
  writeOwnership,
} from "../../src/controller/store/ownership-record";
import { takeOver } from "../../src/controller/store/takeover";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { type HelloAnswer, terminalDetailsSchema } from "../../src/shared/link/schemas";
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

function hasAgentTerminal(hello: HelloAnswer): boolean {
  if (!Array.isArray(hello.terminals)) {
    return false;
  }
  for (const entry of hello.terminals) {
    const parsed = terminalDetailsSchema.safeParse(entry);
    if (parsed.success && parsed.data.terminal === "agent" && parsed.data.state === "running") {
      return true;
    }
  }
  return false;
}

function newOperationId(): string {
  return Array.from(systemIdSource.randomBytes(16), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

async function readAgentPid(engine: HostEngine, container: string): Promise<string> {
  const deadline = systemClock.now() + 10000;
  for (;;) {
    const printed = await runInContainer(engine, container, ["cat", "/tmp/manamurl-agent.pid"]);
    if (printed.exitCode === 0 && printed.stdout.trim() !== "") {
      return printed.stdout.trim();
    }
    if (systemClock.now() > deadline) {
      throw new Error("the test agent did not write its process identifier");
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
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
      const written = await writeOwnership(place, owner, 1);
      expect(written.kind).toBe("success");

      const printed = await workspace.exec(["cat", OWNER_FILE]);
      expect(printed.exitCode).toBe(0);
      expect(JSON.parse(printed.stdout)).toEqual({
        version: 1,
        ...owner,
        revision: 2,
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
            revision: 2,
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

  test("STO-37: a takeover keeps the agent", async () => {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      throw new Error(`the processor ${process.arch} has no container program`);
    }
    const code = await buildContainerProgram(process.arch);
    if (code !== 0) {
      throw new Error("the container program did not build");
    }
    const directory = await mkdtemp(join(tmpdir(), "manamurl-ownership-e2e-"));
    const firstHome = join(directory, "first");
    const secondHome = join(directory, "second");
    const made = await makeGitRepository({ "README.md": "Ownership takeover test\n" });
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    const repositoryPath = made.value.path;
    const testAgent = {
      first: () => ["sh", "-c", "echo $$ > /tmp/manamurl-agent.pid; exec sleep 300"],
      resume: () => ["sh", "-c", "echo $$ > /tmp/manamurl-agent.pid; exec sleep 300"],
      env: {},
      promptRoute: "terminal" as const,
    };
    let first: Controller | undefined;
    let second: Controller | undefined;
    let engine: HostEngine | undefined;
    let projectId: string | undefined;
    let workspaceId: string | undefined;
    let cleanupFailures: string[] = [];
    try {
      await mkdir(firstHome, { recursive: true });
      await mkdir(secondHome, { recursive: true });
      const programs: EnginePrograms = {
        podman: { ...target.engine, kind: "podman", program: "podman" },
        docker: { ...target.engine, kind: "docker", program: "docker" },
      };
      const started = await startController({
        env: { ...process.env, MANAMURL_HOME: firstHome },
        clock: systemClock,
        ids: systemIdSource,
        programs,
        agent: testAgent,
      });
      if (started.kind !== "success") {
        throw new Error(started.message);
      }
      first = started.value;
      const running = first;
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
        name: "taken",
        taskPrompt: "Keep the agent",
      });
      if (created.kind !== "success") {
        throw new Error(created.message);
      }
      workspaceId = created.value.workspaceId;
      await waitFor(
        () => {
          const link = running.lifecycle.links.get(workspaceId ?? "");
          if (!link.found) {
            return false;
          }
          const status = link.item.status();
          return status.hello !== undefined && hasAgentTerminal(status.hello);
        },
        30000,
        "the agent terminal running",
      );
      const names = workspaceNames(workspaceId);
      const pidBefore = await readAgentPid(engine, names.main);

      const secondStarted = await startController({
        env: { ...process.env, MANAMURL_HOME: secondHome },
        clock: systemClock,
        ids: systemIdSource,
        programs,
        agent: testAgent,
      });
      if (secondStarted.kind !== "success") {
        throw new Error(secondStarted.message);
      }
      second = secondStarted.value;
      const secondRunning = second;
      await waitFor(
        () => secondRunning.hosts.status("local").state === "online",
        30000,
        "the second local host becoming online",
      );
      await waitFor(
        () => secondRunning.store.get(workspaceKind, [workspaceId ?? ""]).found,
        30000,
        "the second controller adopting the workspace",
      );
      const place = ownerPlace(secondRunning.lifecycle, workspaceId);
      if (place.kind !== "success") {
        throw new Error(place.message);
      }
      const owner = await readOwnership(place.value);
      expect(owner.kind).toBe("success");
      if (owner.kind !== "success" || !owner.value.found) {
        throw new Error("the ownership record is absent before the takeover");
      }
      const taken = await takeOver(secondRunning.lifecycle, {
        operationId: newOperationId(),
        workspaceId,
        by: "person",
        expected: {
          controllerId: owner.value.item.controllerId,
          revision: owner.value.item.revision,
        },
      });
      expect(taken.kind).toBe("success");
      const pidAfter = await readAgentPid(engine, names.main);
      expect(pidAfter).toBe(pidBefore);
      const link = secondRunning.lifecycle.links.get(workspaceId);
      expect(link.found).toBe(true);
      if (link.found) {
        const status = link.item.status();
        expect(status.state).toBe("open");
        expect(status.hello).toBeDefined();
        if (status.hello !== undefined) {
          expect(hasAgentTerminal(status.hello)).toBe(true);
        }
      }
    } finally {
      if (first !== undefined) {
        await first.stop();
      }
      if (second !== undefined) {
        await second.stop();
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
