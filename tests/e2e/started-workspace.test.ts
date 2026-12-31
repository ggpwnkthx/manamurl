import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import type { HostEngine, ProgramResult } from "../../src/controller/containers/host-engine";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { assertNever } from "../../src/shared/bug";
import { found, success } from "../../src/shared/outcome";
import { workspaceKind } from "../../src/shared/records/projects";
import { type E2eLifecycle, openE2eLifecycle } from "../../src/testing/e2e-lifecycle";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";
import { realEnvironment } from "../../src/testing/isolation";

function objectRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return value as Record<string, unknown>;
}

async function runInContainer(
  engine: HostEngine,
  container: string,
  argv: string[],
): Promise<ProgramResult> {
  const result = await engine.run(["exec", container, ...argv]);
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
    case "unknown":
      throw new Error(`${result.kind}: ${result.message} ${result.externalText ?? ""}`);
    default:
      return assertNever(result);
  }
}

async function hostMachine(): Promise<string> {
  const child = Bun.spawn(["uname", "-m"], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, ...realEnvironment },
  });
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  if (exitCode !== 0) {
    throw new Error(`uname -m on the host stopped with ${exitCode}: ${stderr}`);
  }
  return stdout.trim();
}

forEachTarget("started workspace", (target) => {
  let lifecycle: E2eLifecycle | undefined;
  let engine: HostEngine | undefined;
  let repositoryPath: string | undefined;
  let workspaceA: string | undefined;
  let workspaceB: string | undefined;

  const cleanup = async (): Promise<void> => {
    const current = lifecycle;
    lifecycle = undefined;
    try {
      if (current !== undefined) {
        await current.close();
      }
    } finally {
      try {
        await target.cleanup();
      } finally {
        const path = repositoryPath;
        repositoryPath = undefined;
        if (path !== undefined) {
          await rm(path, { recursive: true, force: true });
        }
      }
    }
  };

  const memoryOf = async (workspaceId: string): Promise<unknown> => {
    const inspected = await inspectObject(target.engine, {
      kind: "container",
      name: workspaceNames(workspaceId).main,
    });
    if (inspected.kind !== "success") {
      throw new Error(inspected.message);
    }
    expect(inspected.value.found).toBe(true);
    if (!inspected.value.found) {
      throw new Error(`the engine has no report for workspace ${workspaceId}`);
    }
    const report = objectRecord(inspected.value.item.raw, "the inspect report");
    const hostConfig = objectRecord(report.HostConfig, "the HostConfig");
    return hostConfig.Memory;
  };

  beforeAll(async () => {
    try {
      const made = await makeGitRepository({ "README.md": "Started workspace test\n" });
      if (made.kind !== "success") {
        throw new Error(made.message);
      }
      repositoryPath = made.value.path;
      const opened = await openE2eLifecycle(target);
      lifecycle = opened;
      const projectId = await opened.addProject(repositoryPath);
      const updated = await opened.parts.projects.update(projectId, (old) =>
        success({ ...old, settings: { ...old.settings, memoryMb: 2048 } }),
      );
      if (updated.kind !== "success") {
        throw new Error(updated.message);
      }
      const host = opened.deps.hostOf(LOCAL_HOST_ID);
      if (host.kind !== "success") {
        throw new Error(host.message);
      }
      engine = host.value.engine;
      const first = await createWorkspace(opened.deps, {
        projectId,
        hostId: LOCAL_HOST_ID,
        name: "memory-own",
        taskPrompt: "Start the workspace with its own memory limit",
        values: { memoryMb: found(1024) },
      });
      if (first.kind !== "success") {
        throw new Error(first.message);
      }
      workspaceA = first.value.workspaceId;
      const second = await createWorkspace(opened.deps, {
        projectId,
        hostId: LOCAL_HOST_ID,
        name: "memory-project",
        taskPrompt: "Start the workspace with the project memory limit",
      });
      if (second.kind !== "success") {
        throw new Error(second.message);
      }
      workspaceB = second.value.workspaceId;
    } catch (error) {
      await cleanup();
      throw error;
    }
  });

  afterAll(async () => {
    await cleanup();
  });

  test("IMG-2: the supervisor and the agent command are below the Manamurl directory", async () => {
    const currentEngine = engine;
    const workspaceId = workspaceA;
    if (currentEngine === undefined || workspaceId === undefined) {
      throw new Error("the workspace is not ready");
    }
    const main = workspaceNames(workspaceId).main;
    const listed = await runInContainer(currentEngine, main, [
      "sh",
      "-c",
      [
        "for path in /proc/[0-9]*; do",
        '  [ -r "$path/cmdline" ] || continue',
        "  cmdline=$(tr '\\0' ' ' < \"$path/cmdline\" 2>/dev/null) || continue",
        "  set -- $cmdline",
        '  if [ "$2" = "supervisor" ]; then printf "%s\\n" "$path" | cut -d/ -f3; fi',
        "done",
      ].join("\n"),
    ]);
    expect(listed.exitCode).toBe(0);
    const pids = listed.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    expect(pids).toHaveLength(1);
    const pid = pids[0];
    if (pid === undefined) {
      throw new Error("the supervisor process was not found");
    }
    const program = await runInContainer(currentEngine, main, ["readlink", `/proc/${pid}/exe`]);
    expect(program.exitCode).toBe(0);
    const programPath = program.stdout.trim();
    expect(programPath).toBe("/opt/manamurl/bin/manamurl");

    const search = await runInContainer(currentEngine, main, [
      "find",
      "/",
      "-xdev",
      "-type",
      "f",
      "-name",
      "manamurl*",
      "-perm",
      "/111",
    ]);
    const paths = search.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    expect(paths).toContain(programPath);
    for (const path of paths) {
      expect(path.startsWith("/opt/manamurl/")).toBe(true);
    }
  });

  test("IMG-4: a workspace starts from the images of its processor type", async () => {
    const current = lifecycle;
    const currentEngine = engine;
    const first = workspaceA;
    const second = workspaceB;
    if (
      current === undefined ||
      currentEngine === undefined ||
      first === undefined ||
      second === undefined
    ) {
      throw new Error("the workspaces are not ready");
    }
    for (const workspaceId of [first, second]) {
      const stored = current.deps.store.get(workspaceKind, [workspaceId]);
      expect(stored.found).toBe(true);
      if (stored.found) {
        expect(stored.item.state).toBe("running");
      }
    }
    const expected = await hostMachine();
    const machine = await runInContainer(currentEngine, workspaceNames(first).main, [
      "uname",
      "-m",
    ]);
    expect(machine.exitCode).toBe(0);
    expect(machine.stdout.trim()).toBe(expected);
  });

  test("PRJ-13: each workspace has its own limit or that of the project", async () => {
    const first = workspaceA;
    const second = workspaceB;
    if (first === undefined || second === undefined) {
      throw new Error("the workspaces are not ready");
    }
    expect(await memoryOf(first)).toBe(1073741824);
    expect(await memoryOf(second)).toBe(2147483648);
  });
});
