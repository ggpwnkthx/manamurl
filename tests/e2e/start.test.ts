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
import {
  changeEngine,
  type EngineAccess,
  readEngine,
} from "../../src/controller/engine-results/engine";
import type { EngineObject } from "../../src/controller/engine-results/objects";
import { inspectObject } from "../../src/controller/engine-results/objects";
import type { EnginePrograms } from "../../src/controller/hosts/select-engine";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { startWorkspace } from "../../src/controller/lifecycle/start";
import { changeState, updateWorkspace } from "../../src/controller/lifecycle/transitions";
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

forEachTarget("start", (target) => {
  let controller: Controller | undefined;
  let directory: string | undefined;
  let repositoryPath: string | undefined;
  let projectId: string | undefined;
  let workspace: Outcome<{ workspaceId: string }, string> | undefined;
  const workspaceIds = new Set<string>();
  const taskPrompt = "Start the demo workspace";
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
    directory = await mkdtemp(join(tmpdir(), "manamurl-start-e2e-"));
    const home = join(directory, "home");
    await mkdir(home, { recursive: true });
    const made = await makeGitRepository({ "README.md": "Start test\n" });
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
      name: "demo",
      taskPrompt,
    });
    if (workspace.kind === "success") {
      workspaceIds.add(workspace.value.workspaceId);
    }
  });

  test("LFC-3: a workspace of a project reaches running on a real engine", async () => {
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
    expect(made.kind).toBe("success");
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
    const link = current.lifecycle.links.get(id);
    expect(link.found).toBe(true);
    if (!link.found) {
      return;
    }
    const ping = await link.item.request("ping", {});
    expect(ping.kind).toBe("success");
    if (ping.kind === "success") {
      expect(ping.value).toBe("pong");
    }
  });

  test("GIT-21: a started workspace has its branch", async () => {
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
    const names = workspaceNames(made.value.workspaceId);
    const branch = await readEngine(target.engine, {
      args: ["exec", names.main, "git", "-C", "/workspace", "branch", "--show-current"],
    });
    expect(branch.kind).toBe("success");
    if (branch.kind !== "success" || !branch.value.found) {
      return;
    }
    expect(branch.value.item.exitCode).toBe(0);
    expect(new TextDecoder().decode(branch.value.item.stdout).trim()).toBe("manamurl/demo");
    const status = await readEngine(target.engine, {
      args: ["exec", names.main, "git", "-C", "/workspace", "status", "--porcelain"],
    });
    expect(status.kind).toBe("success");
    if (status.kind !== "success" || !status.value.found) {
      return;
    }
    expect(status.value.item.exitCode).toBe(0);
    expect(new TextDecoder().decode(status.value.item.stdout)).toBe("");
  });

  test("LFC-15: a full start on a real engine gives started", async () => {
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
    expect(stored.item.agentStartMark).toBe("started");
    expect(stored.item.state).toBe("running");
    const names = workspaceNames(id);
    const log = await readEngine(target.engine, {
      args: ["exec", names.main, "cat", "/home/agent/test-agent.log"],
    });
    expect(log.kind).toBe("success");
    if (log.kind !== "success" || !log.value.found) {
      return;
    }
    expect(log.value.item.exitCode).toBe(0);
    const lines = new TextDecoder()
      .decode(log.value.item.stdout)
      .split("\n")
      .filter((line) => line !== "");
    expect(lines).toEqual([taskPrompt]);
  });

  test("LFC-22: a real container without a conversation gets the task prompt", async () => {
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
    const removed = await changeEngine(target.engine, {
      args: ["exec", names.main, "rm", "-f", "/home/agent/test-agent.conversation"],
    });
    expect(removed.kind).toBe("success");
    if (removed.kind === "success" && removed.value.found) {
      expect(removed.value.item.exitCode).toBe(0);
    }
    const stopped = await changeEngine(target.engine, {
      args: ["stop", "--time", "10", names.main],
    });
    expect(stopped.kind).toBe("success");
    const stateChanged = await changeState(current.lifecycle, id, "T8");
    expect(stateChanged.kind).toBe("success");
    const marked = await updateWorkspace(current.store, id, (old) => ({
      ...old,
      agentStartMark: "asked",
      supervisorInstance: "b".repeat(32),
    }));
    expect(marked.kind).toBe("success");
    const restarted = await startWorkspace(current.lifecycle, id, "other_start");
    expect(restarted).toEqual(success({ state: "running" }));
    const log = await readEngine(target.engine, {
      args: ["exec", names.main, "cat", "/home/agent/test-agent.log"],
    });
    expect(log.kind).toBe("success");
    if (log.kind !== "success" || !log.value.found) {
      return;
    }
    expect(log.value.item.exitCode).toBe(0);
    const lines = new TextDecoder()
      .decode(log.value.item.stdout)
      .split("\n")
      .filter((line) => line !== "");
    expect(lines.slice(-2)).toEqual(["--continue", taskPrompt]);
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
