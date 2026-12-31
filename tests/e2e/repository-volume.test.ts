import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { HostEngine } from "../../src/controller/containers/host-engine";
import { repositoryVolumeName, workspaceNames } from "../../src/controller/data-model/object-names";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { syncWorkspace } from "../../src/controller/git-flow/sync";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { assertNever } from "../../src/shared/bug";
import { type E2eLifecycle, openE2eLifecycle } from "../../src/testing/e2e-lifecycle";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";

type WorkspaceCase = {
  workspaceId: string;
  projectId: string;
  head: string;
  repositoryPath: string;
};

function gitIn(path: string, args: string[]): string {
  const result = Bun.spawnSync(["git", "-C", path, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  if (result.exitCode !== 0) {
    const stderr = new TextDecoder().decode(result.stderr).trim();
    throw new Error(`git ${args.join(" ")} failed: ${stderr}`);
  }
  return new TextDecoder().decode(result.stdout).trim();
}

function mountEntries(raw: unknown): Record<string, unknown>[] {
  if (typeof raw !== "object" || raw === null) {
    return [];
  }
  const mounts = (raw as { Mounts?: unknown }).Mounts;
  if (!Array.isArray(mounts)) {
    return [];
  }
  return mounts.filter(
    (entry): entry is Record<string, unknown> =>
      typeof entry === "object" && entry !== null && !Array.isArray(entry),
  );
}

async function inspectContainer(engine: EngineAccess, name: string) {
  const inspected = await inspectObject(engine, { kind: "container", name });
  if (inspected.kind !== "success") {
    throw new Error(inspected.message);
  }
  if (!inspected.value.found) {
    throw new Error(`the container ${name} is absent`);
  }
  return inspected.value.item;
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
  let lifecycle: E2eLifecycle | undefined;
  let hostEngine: HostEngine | undefined;
  const repositories: string[] = [];
  const workspaces: WorkspaceCase[] = [];

  function getLifecycle(): E2eLifecycle {
    if (lifecycle === undefined) {
      throw new Error("the lifecycle is not open");
    }
    return lifecycle;
  }

  function getHostEngine(): HostEngine {
    if (hostEngine === undefined) {
      throw new Error("the host engine is not open");
    }
    return hostEngine;
  }

  function getWorkspace(index: number): WorkspaceCase {
    const item = workspaces[index];
    if (item === undefined) {
      throw new Error(`workspace ${index} is absent`);
    }
    return item;
  }

  beforeAll(async () => {
    const firstOrigin = await makeGitRepository({ "README.md": "First origin\n" });
    if (firstOrigin.kind !== "success") {
      throw new Error(firstOrigin.message);
    }
    repositories.push(firstOrigin.value.path);
    const secondOrigin = await makeGitRepository({ "README.md": "Second origin\n" });
    if (secondOrigin.kind !== "success") {
      throw new Error(secondOrigin.message);
    }
    repositories.push(secondOrigin.value.path);

    const opened = await openE2eLifecycle(target);
    lifecycle = opened;
    const host = opened.deps.hostOf(LOCAL_HOST_ID);
    if (host.kind !== "success") {
      throw new Error(host.message);
    }
    hostEngine = host.value.engine;
    const firstProject = await opened.addProject(firstOrigin.value.path);
    const secondProject = await opened.addProject(secondOrigin.value.path);
    const firstWorkspace = await createWorkspace(opened.deps, {
      projectId: firstProject,
      hostId: LOCAL_HOST_ID,
      name: "first",
      taskPrompt: "Start the first workspace",
    });
    if (firstWorkspace.kind !== "success") {
      throw new Error(firstWorkspace.message);
    }
    const secondWorkspace = await createWorkspace(opened.deps, {
      projectId: secondProject,
      hostId: LOCAL_HOST_ID,
      name: "second",
      taskPrompt: "Start the second workspace",
    });
    if (secondWorkspace.kind !== "success") {
      throw new Error(secondWorkspace.message);
    }
    workspaces.push(
      {
        workspaceId: firstWorkspace.value.workspaceId,
        projectId: firstProject,
        head: firstOrigin.value.head,
        repositoryPath: firstOrigin.value.path,
      },
      {
        workspaceId: secondWorkspace.value.workspaceId,
        projectId: secondProject,
        head: secondOrigin.value.head,
        repositoryPath: secondOrigin.value.path,
      },
    );
  });

  test("GIT-18: the main container cannot write to the repository volume", async () => {
    const engine = getHostEngine();
    const first = getWorkspace(0);
    const main = workspaceNames(first.workspaceId).main;

    const touch = await runInContainer(engine, main, ["touch", "/manamurl/repo/x"]);
    expect(touch.exitCode).not.toBe(0);
    expect(touch.stderr).toContain("Read-only file system");

    const resolve = await runInContainer(engine, main, [
      "git",
      "-C",
      "/manamurl/repo",
      "rev-parse",
      "refs/heads/main",
    ]);
    expect(resolve.exitCode).toBe(0);
    expect(resolve.stdout.trim()).toBe(first.head);

    const internal = await runInContainer(engine, main, [
      "git",
      "-C",
      "/manamurl/repo",
      "for-each-ref",
      "refs/manamurl",
    ]);
    expect(internal.exitCode).toBe(0);
    expect(internal.stdout.trim()).toBe("");
  });

  test("DAT-26: each workspace has the commits of its own origin", async () => {
    const engine = getHostEngine();
    const first = getWorkspace(0);
    const second = getWorkspace(1);
    expect(first.head).not.toBe(second.head);

    for (const item of [first, second]) {
      const main = workspaceNames(item.workspaceId).main;
      const resolve = await runInContainer(engine, main, [
        "git",
        "-C",
        "/manamurl/repo",
        "rev-parse",
        "refs/heads/main",
      ]);
      expect(resolve.exitCode).toBe(0);
      expect(resolve.stdout.trim()).toBe(item.head);

      const container = await inspectContainer(target.engine, main);
      const mount = mountEntries(container.raw).find(
        (entry) => entry.Destination === "/manamurl/repo",
      );
      expect(mount).toBeDefined();
      if (mount === undefined) {
        continue;
      }
      expect(mount.Name).toBe(repositoryVolumeName(item.projectId));
      expect(mount.RW).toBe(false);
    }
  });

  test("DAT-28: a refresh writes only through a helper container", async () => {
    const current = getLifecycle();
    const engine = getHostEngine();
    const first = getWorkspace(0);
    const volume = repositoryVolumeName(first.projectId);
    const before = current.commands.length;

    await writeFile(join(first.repositoryPath, "second.txt"), "Second commit\n");
    gitIn(first.repositoryPath, ["add", "-A"]);
    gitIn(first.repositoryPath, ["commit", "-m", "Second commit"]);
    const newHead = gitIn(first.repositoryPath, ["rev-parse", "HEAD"]);
    expect(newHead).not.toBe(first.head);

    const synced = await syncWorkspace(current.deps, first.workspaceId);
    if (synced.kind !== "success") {
      throw new Error(
        synced.kind === "failure" ? synced.message : `${synced.cause}: ${synced.message}`,
      );
    }

    const later = current.commands.slice(before);
    const creates = later.filter(
      (args) => args.includes("create") && args.some((arg) => arg.includes(volume)),
    );
    expect(creates.length).toBe(1);
    const helper = creates[0];
    expect(helper).toBeDefined();
    if (helper !== undefined) {
      expect(helper).toContain("manamurl.role=helper");
    }

    const main = workspaceNames(first.workspaceId).main;
    const resolve = await runInContainer(engine, main, [
      "git",
      "-C",
      "/manamurl/repo",
      "rev-parse",
      "refs/heads/main",
    ]);
    expect(resolve.exitCode).toBe(0);
    expect(resolve.stdout.trim()).toBe(newHead);
  });

  afterAll(async () => {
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
        for (const path of repositories) {
          await rm(path, { recursive: true, force: true });
        }
      }
    }
  });
});
