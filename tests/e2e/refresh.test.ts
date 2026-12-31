import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { countRunningOfProject } from "../../src/controller/components/project-count";
import { controllerFiles } from "../../src/controller/data-model/controller-files";
import { createRefresher } from "../../src/controller/git-flow/refresh";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { systemClock } from "../../src/shared/clock";
import { projectKind, workspaceKind } from "../../src/shared/records/projects";
import { type E2eLifecycle, openE2eLifecycle } from "../../src/testing/e2e-lifecycle";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";
import { type GitServer, startGitServer } from "../../src/testing/git-server";
import { runProgram } from "../../src/testing/run-program";
import { TestClock } from "../../src/testing/test-clock";

const MIRROR_LIMIT_MS = 20000;
const POLL_MS = 50;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, () => resolve());
  });
}

async function runGit(directory: string, args: string[]): Promise<string> {
  const result = await runProgram(["git", "-C", directory, ...args]);
  if (result.kind !== "success") {
    throw new Error(`git ${args.join(" ")} failed: ${result.message}`);
  }
  if (result.value.exitCode !== 0) {
    const stderr = result.value.stderr.trim();
    throw new Error(
      `git ${args.join(" ")} exited with ${result.value.exitCode}${stderr === "" ? "" : `: ${stderr}`}`,
    );
  }
  return result.value.stdout.trim();
}

async function waitForMirrorCommit(
  mirror: string,
  expected: string,
  limitMs: number,
): Promise<string> {
  const deadline = systemClock.now() + limitMs;
  let last = "";
  for (;;) {
    const result = await runProgram(["git", "-C", mirror, "rev-parse", "refs/heads/main"]);
    if (result.kind === "success" && result.value.exitCode === 0) {
      last = result.value.stdout.trim();
      if (last === expected) {
        return last;
      }
    } else if (result.kind === "success") {
      last = result.value.stderr.trim();
    } else {
      last = result.message;
    }
    if (systemClock.now() >= deadline) {
      throw new Error(`the mirror did not reach commit ${expected} in ${limitMs} ms: ${last}`);
    }
    // Wait in real time for the git fetch that the test clock started.
    await wait(POLL_MS);
  }
}

function required<T>(value: T | undefined, what: string): T {
  if (value === undefined) {
    throw new Error(`${what} was not made`);
  }
  return value;
}

forEachTarget("Refresh", (target) => {
  let repositoryPath: string | undefined;
  let gitServer: GitServer | undefined;
  let lifecycle: E2eLifecycle | undefined;
  let projectId: string | undefined;
  let workspaceId: string | undefined;

  beforeAll(async () => {
    const repository = await makeGitRepository({ "README.md": "Refresh test\n" });
    if (repository.kind !== "success") {
      throw new Error(repository.message);
    }
    repositoryPath = repository.value.path;
    gitServer = await startGitServer(dirname(repositoryPath));
    lifecycle = await openE2eLifecycle(target);
    projectId = await lifecycle.addProject(gitServer.url(basename(repositoryPath)));
    const created = await createWorkspace(lifecycle.deps, {
      projectId,
      hostId: LOCAL_HOST_ID,
      taskPrompt: "Refresh test",
    });
    if (created.kind !== "success") {
      throw new Error(created.message);
    }
    workspaceId = created.value.workspaceId;
  });

  afterAll(async () => {
    try {
      if (lifecycle !== undefined) {
        await lifecycle.close();
      }
    } finally {
      try {
        if (gitServer !== undefined) {
          await gitServer.stop();
        }
      } finally {
        if (repositoryPath !== undefined) {
          await rm(repositoryPath, { recursive: true, force: true });
        }
      }
    }
  });

  test("GIT-2: a running workspace starts the interval", async () => {
    const repo = required(repositoryPath, "the local repository");
    const server = required(gitServer, "the git server");
    const life = required(lifecycle, "the lifecycle");
    const project = required(projectId, "the project");
    const workspace = required(workspaceId, "the workspace");

    await runGit(repo, ["commit", "--allow-empty", "-m", "A new commit"]);
    const newHead = await runGit(repo, ["rev-parse", "HEAD"]);
    const requestsBefore = server.requests().length;
    const clock = new TestClock(0);
    const refresher = createRefresher({
      clock,
      records: life.parts.projects,
      directories: life.deps.dirs,
      countRunning: (id) => countRunningOfProject(life.deps.store, id),
    });
    refresher.start();
    try {
      clock.advance(120000);
      const mirror = controllerFiles(life.deps.dirs).mirror(project);
      const head = await waitForMirrorCommit(mirror, newHead, MIRROR_LIMIT_MS);
      expect(head).toBe(newHead);
      expect(server.requests().length).toBeGreaterThan(requestsBefore);

      const stopped = await stopWorkspace(life.deps, workspace);
      expect(stopped.kind).toBe("success");
      const requestsAfterStop = server.requests().length;
      await runGit(repo, ["commit", "--allow-empty", "-m", "A later commit"]);
      clock.advance(240000);
      // A refresh starts git in another process, so its request arrives later in real time.
      await wait(2000);
      expect(server.requests().length).toBe(requestsAfterStop);
    } finally {
      await refresher.stop();
      await server.stop();
    }
  });

  test("GIT-3: a workspace starts while the origin is stopped", async () => {
    const server = required(gitServer, "the git server");
    const life = required(lifecycle, "the lifecycle");
    const project = required(projectId, "the project");

    await server.stop();
    const created = await createWorkspace(life.deps, {
      projectId: project,
      hostId: LOCAL_HOST_ID,
      taskPrompt: "Start while the origin is stopped",
    });
    expect(created.kind).toBe("success");
    if (created.kind !== "success") {
      return;
    }
    const storedWorkspace = life.deps.store.get(workspaceKind, [created.value.workspaceId]);
    expect(storedWorkspace.found).toBe(true);
    if (!storedWorkspace.found) {
      return;
    }
    expect(storedWorkspace.item.state).toBe("running");
    const mirror = controllerFiles(life.deps.dirs).mirror(project);
    const mirrorHead = await runGit(mirror, ["rev-parse", "refs/heads/main"]);
    expect(storedWorkspace.item.baseCommit).toBe(mirrorHead);
    const storedProject = life.deps.store.get(projectKind, [project]);
    expect(storedProject.found).toBe(true);
    if (!storedProject.found) {
      return;
    }
    expect(storedProject.item.refreshFailure ?? "").not.toBe("");
  });
});
