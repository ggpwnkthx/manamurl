import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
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
import { startWorkspace } from "../../src/controller/lifecycle/start";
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

async function removeAllWorkspaceObjects(
  engine: EngineAccess,
  workspaceIds: readonly string[],
  projectId: string | undefined,
): Promise<string[]> {
  const ids = [...new Set(workspaceIds)];
  const containers: EngineObject[] = [];
  const networks: EngineObject[] = [];
  const volumes: EngineObject[] = [];
  for (const workspaceId of ids) {
    const names = workspaceNames(workspaceId);
    containers.push(
      { kind: "container", name: names.main },
      { kind: "container", name: names.gate },
      { kind: "container", name: names.newGate },
      { kind: "container", name: names.engine },
    );
    networks.push({ kind: "network", name: names.network });
    volumes.push(
      { kind: "volume", name: names.codeVolume },
      { kind: "volume", name: names.homeVolume },
      { kind: "volume", name: names.engineVolume },
      { kind: "volume", name: names.ownerVolume },
    );
  }
  if (projectId !== undefined) {
    volumes.push({ kind: "volume", name: repositoryVolumeName(projectId) });
  }
  const failures: string[] = [];
  for (const object of [...containers, ...networks, ...volumes]) {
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

async function deleteStore(home: string): Promise<void> {
  const state = join(home, "state");
  const entries = await readdir(state);
  for (const entry of entries) {
    if (entry === "store.db" || entry.startsWith("store.db-") || entry === "store.owner") {
      await rm(join(state, entry), { force: true });
    }
  }
}

async function hasTestAgent(engine: HostEngine, container: string): Promise<boolean> {
  const result = await runInContainer(engine, container, [
    "sh",
    "-c",
    "grep -aq '[t]est-agent.sh' /proc/[0-9]*/cmdline",
  ]);
  return result.exitCode === 0;
}

async function waitForAgentProcess(
  engine: HostEngine,
  container: string,
  present: boolean,
  what: string,
): Promise<void> {
  const deadline = systemClock.now() + 15000;
  for (;;) {
    if ((await hasTestAgent(engine, container)) === present) {
      return;
    }
    if (systemClock.now() > deadline) {
      throw new Error(`${what} did not happen in 15000 ms`);
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

async function takeOverOwned(controller: Controller, workspaceId: string): Promise<void> {
  const place = ownerPlace(controller.lifecycle, workspaceId);
  if (place.kind !== "success") {
    throw new Error(place.message);
  }
  const owner = await readOwnership(place.value);
  if (owner.kind !== "success" || !owner.value.found) {
    throw new Error("the ownership record is absent before the takeover");
  }
  const taken = await takeOver(controller.lifecycle, {
    operationId: newOperationId(),
    workspaceId,
    by: "person",
    expected: {
      controllerId: owner.value.item.controllerId,
      revision: owner.value.item.revision,
    },
  });
  if (taken.kind !== "success") {
    throw new Error(taken.message);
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
          const stored = running.store.get(workspaceKind, [workspaceId ?? ""]);
          return stored.found && stored.item.state === "running";
        },
        30000,
        "the workspace becoming running",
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

  test("STO-39 LFC-41 LFC-50: a real workspace continues after a lost store", async () => {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      throw new Error(`the processor ${process.arch} has no container program`);
    }
    const code = await buildContainerProgram(process.arch);
    if (code !== 0) {
      throw new Error("the container program did not build");
    }
    const directory = await mkdtemp(join(tmpdir(), "manamurl-ownership-e2e-"));
    const home = join(directory, "home");
    const made = await makeGitRepository({ "README.md": "Lost store recovery test\n" });
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    const repositoryPath = made.value.path;
    const agent = {
      first: (text: string) => ["/home/agent/test-agent.sh", text],
      resume: () => ["/home/agent/test-agent.sh", "--continue"],
      env: {},
      promptRoute: "argument" as const,
    };
    let controller: Controller | undefined;
    let engine: HostEngine | undefined;
    let projectId: string | undefined;
    const workspaceIds: string[] = [];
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
      const script = readFileSync(join(import.meta.dir, "../../src/testing/test-agent.sh"), "utf8");
      const firstLineEnd = script.indexOf("\n");
      const firstLine = firstLineEnd === -1 ? `${script}\n` : script.slice(0, firstLineEnd + 1);
      const rest = firstLineEnd === -1 ? "" : script.slice(firstLineEnd + 1);
      const setup = `cat > /home/agent/test-agent.sh <<'MANAMURL_TEST_AGENT_SCRIPT'\n${firstLine}echo $$ > /tmp/manamurl-agent.pid\n${rest}MANAMURL_TEST_AGENT_SCRIPT\nchmod 0755 /home/agent/test-agent.sh`;
      const configured = await running.projects.set({ kind: "person" }, projectId, { setup });
      if (configured.kind !== "success") {
        throw new Error(configured.message);
      }
      const first = await createWorkspace(running.lifecycle, {
        projectId,
        hostId: "local",
        name: "continues",
        taskPrompt: "Continue after the loss",
      });
      if (first.kind !== "success") {
        throw new Error(first.message);
      }
      const firstId = first.value.workspaceId;
      workspaceIds.push(firstId);
      await waitFor(
        () => {
          const stored = running.store.get(workspaceKind, [firstId]);
          return stored.found && stored.item.state === "running";
        },
        30000,
        "the first workspace becoming running",
      );
      const firstNames = workspaceNames(firstId);
      const pidBefore = await readAgentPid(engine, firstNames.main);

      const second = await createWorkspace(running.lifecycle, {
        projectId,
        hostId: "local",
        name: "quiet",
        taskPrompt: "Wait for a command",
      });
      if (second.kind !== "success") {
        throw new Error(second.message);
      }
      const secondId = second.value.workspaceId;
      workspaceIds.push(secondId);
      await waitFor(
        () => {
          const stored = running.store.get(workspaceKind, [secondId]);
          return stored.found && stored.item.state === "running";
        },
        30000,
        "the second workspace becoming running",
      );
      const secondNames = workspaceNames(secondId);
      await readAgentPid(engine, secondNames.main);
      const secondLink = running.lifecycle.links.get(secondId);
      if (!secondLink.found) {
        throw new Error("the second workspace has no link");
      }
      const closed = await secondLink.item.request("term.close", {
        op: newOperationId(),
        terminal: "agent",
      });
      if (closed.kind !== "success") {
        throw new Error(closed.kind === "failure" ? closed.message : closed.cause);
      }
      await waitForAgentProcess(engine, secondNames.main, false, "the second agent ending");

      await running.stop();
      controller = undefined;
      await deleteStore(home);

      const restarted = await startController({
        env: { ...process.env, MANAMURL_HOME: home },
        clock: systemClock,
        ids: systemIdSource,
        programs,
        agent,
      });
      if (restarted.kind !== "success") {
        throw new Error(restarted.message);
      }
      controller = restarted.value;
      const again = controller;
      await waitFor(
        () => again.hosts.status("local").state === "online",
        30000,
        "the local host becoming online after the store loss",
      );
      await waitFor(
        () =>
          again.store.get(workspaceKind, [firstId]).found &&
          again.store.get(workspaceKind, [secondId]).found,
        30000,
        "the controller adopting both workspaces after the store loss",
      );
      await takeOverOwned(again, firstId);
      await takeOverOwned(again, secondId);

      const pidAfter = await readAgentPid(engine, firstNames.main);
      expect(pidAfter).toBe(pidBefore);
      expect(await hasTestAgent(engine, secondNames.main)).toBe(false);
      const startedAgain = await startWorkspace(again.lifecycle, secondId, "other_start");
      if (startedAgain.kind !== "success") {
        throw new Error(startedAgain.message);
      }
      await waitForAgentProcess(engine, secondNames.main, true, "the second agent starting");
      expect(await hasTestAgent(engine, secondNames.main)).toBe(true);
    } finally {
      if (controller !== undefined) {
        for (const stored of controller.store.list(workspaceKind)) {
          workspaceIds.push(stored.value.id);
        }
        await controller.stop();
      }
      cleanupFailures = await removeAllWorkspaceObjects(target.engine, workspaceIds, projectId);
      await rm(repositoryPath, { recursive: true, force: true });
      await rm(directory, { recursive: true, force: true });
    }
    if (cleanupFailures.length > 0) {
      throw new Error(`cleanup failed: ${cleanupFailures.join("; ")}`);
    }
  });

  test("STO-39 CMP-35: the name of the supervisor is used", async () => {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      throw new Error(`the processor ${process.arch} has no container program`);
    }
    const code = await buildContainerProgram(process.arch);
    if (code !== 0) {
      throw new Error("the container program did not build");
    }
    const directory = await mkdtemp(join(tmpdir(), "manamurl-ownership-e2e-"));
    const home = join(directory, "home");
    const made = await makeGitRepository({ "README.md": "Supervisor name recovery test\n" });
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    const repositoryPath = made.value.path;
    const agent = {
      first: () => ["sh", "-c", "exec sleep 300"],
      resume: () => ["sh", "-c", "exec sleep 300"],
      env: {},
      promptRoute: "terminal" as const,
    };
    let controller: Controller | undefined;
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
      const created = await createWorkspace(running.lifecycle, {
        projectId,
        hostId: "local",
        name: "before-rename",
        taskPrompt: "Rename me",
      });
      if (created.kind !== "success") {
        throw new Error(created.message);
      }
      workspaceId = created.value.workspaceId;
      await waitFor(
        () => {
          const stored = running.store.get(workspaceKind, [workspaceId ?? ""]);
          return stored.found && stored.item.state === "running";
        },
        30000,
        "the workspace becoming running",
      );
      const link = running.lifecycle.links.get(workspaceId);
      if (!link.found) {
        throw new Error("the workspace has no link");
      }
      const renamed = await link.item.request("rename", {
        op: newOperationId(),
        name: "shop-fix",
      });
      if (renamed.kind !== "success") {
        throw new Error(renamed.kind === "failure" ? renamed.message : renamed.cause);
      }
      await running.stop();
      controller = undefined;
      await deleteStore(home);

      const restarted = await startController({
        env: { ...process.env, MANAMURL_HOME: home },
        clock: systemClock,
        ids: systemIdSource,
        programs,
        agent,
      });
      if (restarted.kind !== "success") {
        throw new Error(restarted.message);
      }
      controller = restarted.value;
      const again = controller;
      await waitFor(
        () => again.hosts.status("local").state === "online",
        30000,
        "the local host becoming online after the store loss",
      );
      await waitFor(
        () => again.store.get(workspaceKind, [workspaceId ?? ""]).found,
        30000,
        "the controller adopting the workspace after the store loss",
      );
      await takeOverOwned(again, workspaceId);
      const stored = again.store.get(workspaceKind, [workspaceId]);
      expect(stored.found).toBe(true);
      if (stored.found) {
        expect(stored.item.name).toBe("shop-fix");
      }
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
