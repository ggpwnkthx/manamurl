import { afterAll, beforeAll, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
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
import type { EnginePrograms } from "../../src/controller/hosts/select-engine";
import { createImageBuilder } from "../../src/controller/images/image-builder";
import { ensureWorkspaceImages } from "../../src/controller/images/image-set";
import { productPrograms } from "../../src/controller/images/workspace-image";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { restartWorkspace } from "../../src/controller/lifecycle/restart";
import { startWorkspace } from "../../src/controller/lifecycle/start";
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import type { Outcome } from "../../src/shared/outcome";
import { success } from "../../src/shared/outcome";
import { workspaceKind } from "../../src/shared/records/projects";
import { forEachTarget } from "../../src/testing/e2e-target";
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

function outputText(output: { stdout: Uint8Array }): string {
  return new TextDecoder().decode(output.stdout);
}

function namesOf(output: string): string[] {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

forEachTarget("stop", (target) => {
  let controller: Controller | undefined;
  let directory: string | undefined;
  let repositoryPath: string | undefined;
  let projectId: string | undefined;
  let workspace: Outcome<{ workspaceId: string }, string> | undefined;
  const workspaceIds = new Set<string>();
  const imagesToRemove: string[] = [];
  const taskPrompt = "Stop the demo workspace";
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
    directory = await mkdtemp(join(tmpdir(), "manamurl-stop-e2e-"));
    const home = join(directory, "home");
    await mkdir(home, { recursive: true });
    const made = await makeGitRepository({ "README.md": "Stop test\n" });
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

  test("LFC-26: a stop keeps the volumes and the network", async () => {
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
    const wrote = await changeEngine(target.engine, {
      args: [
        "exec",
        names.main,
        "bash",
        "-c",
        "printf stop > /workspace/stop-marker && printf stop > /home/agent/stop-marker",
      ],
    });
    expect(wrote.kind).toBe("success");
    if (wrote.kind === "success" && wrote.value.found) {
      expect(wrote.value.item.exitCode).toBe(0);
    }

    const volumesBefore = await readEngine(target.engine, {
      args: ["volume", "ls", "--format", "{{.Name}}"],
    });
    const networksBefore = await readEngine(target.engine, {
      args: ["network", "ls", "--format", "{{.Name}}"],
    });
    expect(volumesBefore.kind).toBe("success");
    expect(networksBefore.kind).toBe("success");
    if (
      volumesBefore.kind !== "success" ||
      !volumesBefore.value.found ||
      networksBefore.kind !== "success" ||
      !networksBefore.value.found
    ) {
      return;
    }

    const stopped = await stopWorkspace(current.lifecycle, id);
    expect(stopped).toEqual(success({ state: "stopped" }));
    const stored = current.store.get(workspaceKind, [id]);
    expect(stored.found).toBe(true);
    if (!stored.found) {
      return;
    }
    expect(stored.item.state).toBe("stopped");

    const listed = await readEngine(target.engine, {
      args: ["ps", "--all", "--filter", `label=manamurl.workspace=${id}`, "--format", "{{.Names}}"],
    });
    expect(listed.kind).toBe("success");
    if (listed.kind === "success" && listed.value.found) {
      for (const name of namesOf(outputText(listed.value.item))) {
        const inspected = await inspectObject(target.engine, { kind: "container", name });
        expect(inspected.kind).toBe("success");
        if (inspected.kind === "success" && inspected.value.found) {
          expect(inspected.value.item.running).toBe(false);
        }
      }
    }

    const volumesAfter = await readEngine(target.engine, {
      args: ["volume", "ls", "--format", "{{.Name}}"],
    });
    const networksAfter = await readEngine(target.engine, {
      args: ["network", "ls", "--format", "{{.Name}}"],
    });
    expect(volumesAfter.kind).toBe("success");
    expect(networksAfter.kind).toBe("success");
    if (
      volumesAfter.kind === "success" &&
      volumesAfter.value.found &&
      networksAfter.kind === "success" &&
      networksAfter.value.found
    ) {
      expect(outputText(volumesAfter.value.item)).toBe(outputText(volumesBefore.value.item));
      expect(outputText(networksAfter.value.item)).toBe(outputText(networksBefore.value.item));
    }
  });

  test("DGN-47: a stop of a real workspace keeps its log", async () => {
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
    const before = current.store.get(workspaceKind, [id]);
    expect(before.found).toBe(true);
    if (before.found) {
      expect(before.item.state).toBe("stopped");
    }

    const started = await startWorkspace(current.lifecycle, id, "other_start");
    expect(started).toEqual(success({ state: "running" }));

    const stopped = await stopWorkspace(current.lifecycle, id);
    expect(stopped).toEqual(success({ state: "stopped" }));
    const stored = current.store.get(workspaceKind, [id]);
    expect(stored.found).toBe(true);
    if (stored.found) {
      expect(stored.item.state).toBe("stopped");
    }

    const stateDirectory = current.directories.state;
    const files = readdirSync(stateDirectory).filter(
      (name) => name.startsWith(`supervisor-${id}-`) && name.endsWith(".log"),
    );
    expect(files.length).toBeGreaterThan(0);
    const newest = files.sort().at(-1);
    expect(newest).toBeDefined();
    if (newest !== undefined) {
      const text = readFileSync(join(stateDirectory, newest), "utf8");
      expect(text).toContain('"event":"supervisor.start"');
    }
  });

  test("LFC-13: a restart keeps the files", async () => {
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

    const wrote = await changeEngine(target.engine, {
      args: ["exec", names.main, "bash", "-c", "printf restart > /workspace/restart-marker"],
    });
    expect(wrote.kind).toBe("success");
    if (wrote.kind === "success" && wrote.value.found) {
      expect(wrote.value.item.exitCode).toBe(0);
    }
    const committed = await changeEngine(target.engine, {
      args: [
        "exec",
        names.main,
        "bash",
        "-c",
        "cd /workspace && git add restart-marker && git -c user.name=Manamurl -c user.email=manamurl@example.invalid commit -m 'restart marker'",
      ],
    });
    expect(committed.kind).toBe("success");
    if (committed.kind === "success" && committed.value.found) {
      expect(committed.value.item.exitCode).toBe(0);
    }

    const before = await inspectObject(target.engine, { kind: "container", name: names.main });
    expect(before.kind).toBe("success");
    let beforeId: string | undefined;
    if (before.kind === "success" && before.value.found) {
      beforeId = before.value.item.id;
    }
    expect(beforeId).toBeDefined();

    const restarted = await restartWorkspace(current.lifecycle, id);
    expect(restarted).toEqual(success({ state: "running" }));

    const stored = current.store.get(workspaceKind, [id]);
    expect(stored.found).toBe(true);
    if (stored.found) {
      expect(stored.item.state).toBe("running");
    }

    const marker = await readEngine(target.engine, {
      args: ["exec", names.main, "cat", "/workspace/restart-marker"],
    });
    expect(marker.kind).toBe("success");
    if (marker.kind === "success" && marker.value.found) {
      expect(marker.value.item.exitCode).toBe(0);
      expect(outputText(marker.value.item).trim()).toBe("restart");
    }
    const log = await readEngine(target.engine, {
      args: ["exec", names.main, "git", "-C", "/workspace", "log", "-1", "--format=%s"],
    });
    expect(log.kind).toBe("success");
    if (log.kind === "success" && log.value.found) {
      expect(log.value.item.exitCode).toBe(0);
      expect(outputText(log.value.item).trim()).toBe("restart marker");
    }

    const after = await inspectObject(target.engine, { kind: "container", name: names.main });
    expect(after.kind).toBe("success");
    let afterId: string | undefined;
    if (after.kind === "success" && after.value.found) {
      afterId = after.value.item.id;
    }
    expect(afterId).toBeDefined();
    if (beforeId !== undefined && afterId !== undefined) {
      expect(afterId).not.toBe(beforeId);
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
