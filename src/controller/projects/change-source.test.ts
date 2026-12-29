import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Bug } from "../../shared/bug";
import { workspaceKind } from "../../shared/records/projects";
import { makeGitRepository } from "../../testing/git-repository";
import { type GitServer, startGitServer } from "../../testing/git-server";
import { testProjectDeps } from "../../testing/project-deps";
import { exampleWorkspace } from "../../testing/record-examples";
import { runProgram } from "../../testing/run-program";
import { TestClock } from "../../testing/test-clock";
import { controllerFiles } from "../data-model/controller-files";
import { keepBase } from "../git-flow/workspace-refs";
import type { ProjectServiceDeps } from "./project-service";
import { createProjectService } from "./project-service";

type Bench = {
  readonly deps: ProjectServiceDeps;
  readonly clock: TestClock;
  readonly server: GitServer;
  readonly root: string;
  readonly home: string;
};

async function withBench(run: (bench: Bench) => Promise<void>): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), "manamurl-change-source-home-"));
  const root = await mkdtemp(join(tmpdir(), "manamurl-change-source-root-"));
  const clock = new TestClock(1_000_000);
  const deps = await testProjectDeps(home, { clock });
  const server = await startGitServer(root);
  try {
    await run({ deps, clock, server, root, home });
  } finally {
    await server.stop();
    await rm(home, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
}

async function runGitOk(cwd: string, args: string[]): Promise<string> {
  const result = await runProgram(["git", "-C", cwd, ...args]);
  if (result.kind !== "success") {
    throw new Bug(`git helper failed: ${result.message}`);
  }
  if (result.value.exitCode !== 0) {
    throw new Bug(`git ${args.join(" ")} failed: ${result.value.stderr}`);
  }
  return result.value.stdout;
}

async function placeRepository(
  root: string,
  name: string,
  files: Record<string, string> = { "README.md": "shop\n" },
): Promise<{ path: string; head: string }> {
  const made = await makeGitRepository(files);
  if (made.kind !== "success") {
    throw new Bug(`repository was not made: ${made.message}`);
  }
  const path = join(root, name);
  await mkdir(dirname(path), { recursive: true });
  await rename(made.value.path, path);
  return { path, head: made.value.head };
}

async function commitFile(repo: string, name: string, contents: string): Promise<string> {
  await writeFile(join(repo, name), contents);
  await runGitOk(repo, ["add", "-A"]);
  await runGitOk(repo, ["commit", "-m", `add ${name}`]);
  return (await runGitOk(repo, ["rev-parse", "HEAD"])).trim();
}

async function addProject(deps: ProjectServiceDeps, source: string) {
  const service = createProjectService(deps);
  const added = await service.add({ kind: "person" }, { source });
  if (added.kind !== "success") {
    throw new Bug(`project was not added: ${added.message}`);
  }
  return added.value;
}

async function putWorkspace(
  deps: ProjectServiceDeps,
  change: Parameters<typeof exampleWorkspace>[0],
) {
  const record = exampleWorkspace(change);
  const saved = await deps.store.put(workspaceKind, record);
  if (saved.kind !== "success") {
    throw new Bug(`workspace was not saved: ${saved.message}`);
  }
  return record;
}

function mirrorOf(deps: ProjectServiceDeps, projectId: string): string {
  return controllerFiles(deps.directories).mirror(projectId);
}

function mirrorParentOf(deps: ProjectServiceDeps): string {
  return dirname(mirrorOf(deps, "placeholder"));
}

async function expectOnlyMirror(deps: ProjectServiceDeps, projectId: string): Promise<void> {
  expect(await readdir(mirrorParentOf(deps))).toEqual([basename(mirrorOf(deps, projectId))]);
}

async function waitForHang(server: GitServer): Promise<void> {
  let turns = 0;
  while (server.hanging() !== 1) {
    turns += 1;
    if (turns > 100000) {
      throw new Bug("the git server did not hang");
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

test("PRJ-53: a repository without the base commit is refused", async () => {
  await withBench(async ({ deps, root }) => {
    const origin = await placeRepository(root, "origin");
    const project = await addProject(deps, origin.path);
    await putWorkspace(deps, {
      name: "shop",
      projectId: project.id,
      baseCommit: origin.head,
    });
    const other = await placeRepository(root, "other", { "README.md": "other\n" });
    const service = createProjectService(deps);

    const result = await service.setSource({ kind: "person" }, project.id, other.path);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("base_commit_absent");
      expect(result.message).toContain(`shop (${origin.head})`);
    }
    const stored = deps.records.get(project.id);
    expect(stored.found).toBe(true);
    if (stored.found) {
      expect(stored.item.source).toBe(origin.path);
    }
    await expectOnlyMirror(deps, project.id);
  });
});

test("PRJ-53: a full copy of the origin is accepted", async () => {
  await withBench(async ({ deps, root }) => {
    const origin = await placeRepository(root, "origin");
    const project = await addProject(deps, origin.path);
    await putWorkspace(deps, { name: "shop", projectId: project.id, baseCommit: origin.head });
    const nextHead = await commitFile(origin.path, "MORE.md", "more\n");
    const copyPath = join(root, "copy");
    const cloned = await runProgram(["git", "clone", "--mirror", origin.path, copyPath]);
    if (cloned.kind !== "success" || cloned.value.exitCode !== 0) {
      throw new Bug("the mirror clone failed");
    }
    const service = createProjectService(deps);

    const result = await service.setSource({ kind: "person" }, project.id, copyPath);
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.source).toBe(copyPath);
    }
    const stored = deps.records.get(project.id);
    expect(stored.found).toBe(true);
    if (stored.found) {
      expect(stored.item.source).toBe(copyPath);
    }
    const mirrorHead = (
      await runGitOk(mirrorOf(deps, project.id), ["rev-parse", "refs/heads/main"])
    ).trim();
    expect(mirrorHead).toBe(nextHead);
    await expectOnlyMirror(deps, project.id);
  });
});

test("PRJ-54: an address without an answer changes nothing", async () => {
  await withBench(async ({ deps, clock, server, root }) => {
    const origin = await placeRepository(root, "origin");
    const project = await addProject(deps, origin.path);
    await putWorkspace(deps, { name: "shop", projectId: project.id, baseCommit: origin.head });
    await placeRepository(root, "moved");
    const mirror = mirrorOf(deps, project.id);
    const recordBefore = deps.records.get(project.id);
    const refsBefore = await runGitOk(mirror, [
      "for-each-ref",
      "--format=%(refname)%09%(objectname)",
    ]);
    const service = createProjectService(deps);

    server.setMode("hang");
    const pending = service.setSource({ kind: "person" }, project.id, server.url("moved"));
    await waitForHang(server);
    clock.advance(180000);
    const result = await pending;
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("timeout");
    }
    expect(deps.records.get(project.id)).toEqual(recordBefore);
    const refsAfter = await runGitOk(mirror, [
      "for-each-ref",
      "--format=%(refname)%09%(objectname)",
    ]);
    expect(refsAfter).toBe(refsBefore);
    await expectOnlyMirror(deps, project.id);
  });
});

test("PRJ-55: the mirror and the saved work stay", async () => {
  await withBench(async ({ deps, root }) => {
    const origin = await placeRepository(root, "origin");
    const savedHead = await commitFile(origin.path, "SAVED.md", "saved\n");
    const project = await addProject(deps, origin.path);
    const workspace = await putWorkspace(deps, {
      name: "shop",
      projectId: project.id,
      baseCommit: origin.head,
    });
    const mirror = mirrorOf(deps, project.id);
    const kept = await keepBase(deps.clock, mirror, workspace.id, origin.head);
    expect(kept.kind).toBe("success");
    const snapshotRef = `refs/manamurl/${workspace.id}/snapshot`;
    const baseRef = `refs/manamurl/${workspace.id}/base`;
    await runGitOk(mirror, ["update-ref", snapshotRef, savedHead]);
    const snapshotBefore = (await runGitOk(mirror, ["rev-parse", snapshotRef])).trim();
    const baseBefore = (await runGitOk(mirror, ["rev-parse", baseRef])).trim();
    const mirrorStatBefore = await stat(mirror);
    const workspaceBefore = deps.store.get(workspaceKind, [workspace.id]);

    const copyPath = join(root, "copy");
    const cloned = await runProgram(["git", "clone", "--mirror", origin.path, copyPath]);
    if (cloned.kind !== "success" || cloned.value.exitCode !== 0) {
      throw new Bug("the mirror clone failed");
    }
    const service = createProjectService(deps);
    const result = await service.setSource({ kind: "person" }, project.id, copyPath);
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.source).toBe(copyPath);
    }

    const snapshotAfter = (await runGitOk(mirror, ["rev-parse", snapshotRef])).trim();
    const baseAfter = (await runGitOk(mirror, ["rev-parse", baseRef])).trim();
    expect(snapshotAfter).toBe(snapshotBefore);
    expect(baseAfter).toBe(baseBefore);
    expect(mirrorOf(deps, project.id)).toBe(mirror);
    expect((await stat(mirror)).ino).toBe(mirrorStatBefore.ino);
    expect(deps.store.get(workspaceKind, [workspace.id])).toEqual(workspaceBefore);
    await expectOnlyMirror(deps, project.id);
  });
});

test("PRJ-16: an empty source address is refused", async () => {
  await withBench(async ({ deps, root }) => {
    const origin = await placeRepository(root, "origin");
    const project = await addProject(deps, origin.path);
    const recordBefore = deps.records.get(project.id);
    const service = createProjectService(deps);

    const empty = await service.setSource({ kind: "person" }, project.id, "");
    expect(empty.kind).toBe("failure");
    if (empty.kind === "failure") {
      expect(empty.reason).toBe("source_not_valid");
    }
    const set = await service.set({ kind: "person" }, project.id, { source: "/x" });
    expect(set.kind).toBe("failure");
    if (set.kind === "failure") {
      expect(set.reason).toBe("not_permitted");
    }
    expect(deps.records.get(project.id)).toEqual(recordBefore);
    await expectOnlyMirror(deps, project.id);
  });
});
