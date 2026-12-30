import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { readLastAudit } from "../../src/controller/containers/audit-record";
import { repositoryVolumeName, workspaceNames } from "../../src/controller/data-model/object-names";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { changeEngine, type EngineAccess } from "../../src/controller/engine-results/engine";
import type { EngineObject } from "../../src/controller/engine-results/objects";
import { inspectObject } from "../../src/controller/engine-results/objects";
import type { EnginePrograms } from "../../src/controller/hosts/select-engine";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { startWorkspace } from "../../src/controller/lifecycle/start";
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { type Outcome, success } from "../../src/shared/outcome";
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
    { kind: "container", name: names.engine },
    { kind: "container", name: names.main },
    { kind: "container", name: names.newGate },
    { kind: "container", name: names.gate },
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

async function execIn(engine: EngineAccess, container: string, argv: string[]): Promise<string> {
  const result = await changeEngine(engine, {
    args: ["exec", container, ...argv],
    timeLimitMs: 30000,
  });
  if (result.kind !== "success") {
    throw new Error(`${result.kind}: ${result.message} ${result.externalText ?? ""}`);
  }
  if (!result.value.found) {
    throw new Error(`the engine gave no answer for exec in ${container}`);
  }
  const item = result.value.item;
  if (item.exitCode !== 0) {
    throw new Error(`exec in ${container} stopped with ${item.exitCode}: ${item.stderr}`);
  }
  return new TextDecoder().decode(item.stdout);
}

function parseEnvironment(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const entry of text.split("\0")) {
    if (entry === "") {
      continue;
    }
    const separator = entry.indexOf("=");
    if (separator === -1) {
      continue;
    }
    values.set(entry.slice(0, separator), entry.slice(separator + 1));
  }
  return values;
}

forEachTarget("nested start", (target) => {
  let controller: Controller | undefined;
  let directory: string | undefined;
  let repositoryPath: string | undefined;
  let projectId: string | undefined;
  let workspace: Outcome<{ workspaceId: string }, string> | undefined;
  const workspaceIds = new Set<string>();
  const taskPrompt = "Start the nested workspace";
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
    directory = await mkdtemp(join(tmpdir(), "manamurl-nested-start-e2e-"));
    const home = join(directory, "home");
    await mkdir(home, { recursive: true });
    const made = await makeGitRepository({ "README.md": "Nested start test\n" });
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    repositoryPath = made.value.path;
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
      name: "nested",
      taskPrompt,
      values: { nested: true, networkMode: "public" },
    });
    if (workspace.kind === "success") {
      workspaceIds.add(workspace.value.workspaceId);
    }
  });

  test("NST-6 ISO-22 ISO-41: the second audit covers three containers", async () => {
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
    const stored = current.store.get(workspaceKind, [id]);
    expect(stored.found).toBe(true);
    if (!stored.found) {
      return;
    }
    expect(stored.item.state).toBe("running");
    const audit = readLastAudit(current.store, id);
    expect(audit.found).toBe(true);
    if (!audit.found) {
      return;
    }
    expect(audit.item.passed).toBe(true);
    const names = workspaceNames(id);
    const keys = Object.keys(audit.item.checks);
    expect(keys.some((key) => key.startsWith(`${names.main}/`))).toBe(true);
    expect(keys.some((key) => key.startsWith(`${names.gate}/`))).toBe(true);
    expect(keys.some((key) => key.startsWith(`${names.engine}/`))).toBe(true);
    expect(audit.item.checks[`${names.main}/kernel-capabilities`]).toBe("ok");
  });

  test("EGR-9: the engine container uses the gate", async () => {
    const made = workspace;
    expect(made).toBeDefined();
    if (made === undefined) {
      return;
    }
    if (made.kind !== "success") {
      throw new Error(made.kind === "failure" ? made.message : `${made.cause}: ${made.message}`);
    }
    const names = workspaceNames(made.value.workspaceId);
    const mainEnvironment = parseEnvironment(
      await execIn(target.engine, names.main, ["cat", "/proc/1/environ"]),
    );
    const engineEnvironment = parseEnvironment(
      await execIn(target.engine, names.engine, ["cat", "/proc/1/environ"]),
    );
    const mainProxy = mainEnvironment.get("HTTPS_PROXY");
    const engineProxy = engineEnvironment.get("HTTPS_PROXY");
    expect(mainProxy).toBeDefined();
    expect(engineProxy).toBeDefined();
    if (mainProxy === undefined || engineProxy === undefined) {
      return;
    }
    expect(engineProxy).not.toBe("");
    expect(engineProxy).toBe(mainProxy);
  });

  test("NST-6: a stop and a start keep the data of the nested engine", async () => {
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
    await execIn(target.engine, names.engine, ["sh", "-c", "printf abc > /storage/tmp/keep"]);

    const stopped = await stopWorkspace(current.lifecycle, id);
    expect(stopped).toEqual(success({ state: "stopped" }));
    const started = await startWorkspace(current.lifecycle, id, "other_start");
    expect(started).toEqual(success({ state: "running" }));

    const content = await execIn(target.engine, names.engine, ["cat", "/storage/tmp/keep"]);
    expect(content).toBe("abc");
    const stored = current.store.get(workspaceKind, [id]);
    expect(stored.found).toBe(true);
    if (stored.found) {
      expect(stored.item.state).toBe("running");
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
