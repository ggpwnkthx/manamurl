import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { success } from "../../shared/outcome";
import { makeExecEngine } from "../../testing/exec-engine";
import { makeGitRepository } from "../../testing/git-repository";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import { runProgram } from "../../testing/run-program";
import { type HostEngine, openHostEngine } from "../containers/host-engine";
import { controllerFiles } from "../data-model/controller-files";
import { workspaceNames } from "../data-model/object-names";
import { makeMirror } from "./mirror";
import { syncWorkspace } from "./sync";

const cleanupPaths: string[] = [];
const cleanupEngines: Array<() => Promise<void>> = [];
const cleanupBenches: Array<() => Promise<void>> = [];

afterAll(async () => {
  for (const stop of cleanupBenches) {
    await stop();
  }
  for (const remove of cleanupEngines) {
    await remove();
  }
  for (const path of cleanupPaths) {
    await rm(path, { recursive: true, force: true });
  }
});

async function git(directory: string, arguments_: string[]): Promise<string> {
  const result = await runProgram(["git", "-C", directory, ...arguments_]);
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  if (result.value.exitCode !== 0) {
    throw new Error(`git ${arguments_.join(" ")} failed: ${result.value.stderr}`);
  }
  return result.value.stdout;
}

type SyncSetup = {
  readonly bench: LifecycleBench;
  readonly originPath: string;
  readonly workspaceId: string;
  readonly workspacePath: string;
  readonly mirror: string;
};

async function makeSyncSetup(options: {
  workspace: "clone" | "empty";
  ageMs?: number;
}): Promise<SyncSetup> {
  const root = await mkdtemp(join(tmpdir(), "manamurl-sync-"));
  cleanupPaths.push(root);
  const bench = await makeLifecycleBench();
  cleanupBenches.push(() => bench.stop());

  const origin = await makeGitRepository({ "file.txt": "initial\n" });
  if (origin.kind !== "success") {
    throw new Error(origin.message);
  }
  cleanupPaths.push(origin.value.path);

  const refreshedAt = options.ageMs === undefined ? undefined : bench.clock.now() - options.ageMs;
  const updated = await bench.deps.projects.update(bench.projectId, (old) =>
    success({
      ...old,
      source: origin.value.path,
      settings: { ...old.settings, mainBranch: "main" },
      ...(refreshedAt === undefined ? {} : { refreshedAt }),
    }),
  );
  if (updated.kind !== "success") {
    throw new Error(updated.message);
  }

  const workspaceId = await bench.addWorkspace({
    state: "running",
    lifecycle: {
      taskPrompt: "Test task",
      attempt: 1,
      adopted: false,
      promptTyped: false,
      images: { workspace: "w1", helper: "h1" },
    },
  });
  const workspacePath = join(root, "workspace");
  if (options.workspace === "clone") {
    await git(root, ["clone", "--quiet", origin.value.path, workspacePath]);
    await git(workspacePath, ["symbolic-ref", "-d", "refs/remotes/origin/HEAD"]);
  } else {
    await git(root, ["init", "--quiet", "-b", "main", workspacePath]);
  }

  const mirror = controllerFiles(bench.deps.dirs).mirror(bench.projectId);
  await mkdir(dirname(mirror), { recursive: true, mode: 0o700 });
  const mirrored = await makeMirror(bench.clock, mirror, origin.value.path);
  if (mirrored.kind !== "success") {
    throw new Error(mirrored.message);
  }

  const helperName = `manamurl-helper-${"h".repeat(10)}`;
  const repoVolume = join(root, "repo-volume");
  const mainName = workspaceNames(workspaceId).main;
  const made = await makeExecEngine({
    [mainName]: { "/workspace": workspacePath },
    [helperName]: { "/manamurl/repo": repoVolume },
  });
  cleanupEngines.push(made.remove);
  bench.deps.ids = {
    randomId: (length: number) => "h".repeat(length),
    randomBytes: (count: number) => new Uint8Array(count),
  };

  const originalHostOf = bench.deps.hostOf;
  const realEngine = openHostEngine(made.engine, bench.engine.facts);
  bench.deps.hostOf = (hostId: string) => {
    const result = originalHostOf(hostId);
    if (result.kind !== "success") {
      return result;
    }
    const host = result.value;
    const virtual = host.engine;
    const wrapped: HostEngine = {
      facts: virtual.facts,
      read: (args) => virtual.read(args),
      change: (args, stdin) => virtual.change(args, stdin),
      run: (args, stdin) => realEngine.run(args, stdin),
      inspect: (kind, name) => virtual.inspect(kind, name),
      readHostFile: (path) => virtual.readHostFile(path),
      openStream: (args) => virtual.openStream(args),
    };
    return success({ ...host, access: made.engine, engine: wrapped });
  };

  return { bench, originPath: origin.value.path, workspaceId, workspacePath, mirror };
}

test("GIT-23: only the git reference of the main branch changes", async () => {
  const setup = await makeSyncSetup({ workspace: "clone" });
  const { bench, originPath, workspaceId, workspacePath } = setup;
  await git(originPath, ["branch", "other"]);
  await git(workspacePath, ["branch", "other"]);

  const initialMain = (await git(originPath, ["rev-parse", "HEAD"])).trim();
  await writeFile(join(originPath, "file.txt"), "main change\n");
  await git(originPath, ["add", "-A"]);
  await git(originPath, ["commit", "-m", "main change"]);
  const newMain = (await git(originPath, ["rev-parse", "HEAD"])).trim();
  expect(newMain).not.toBe(initialMain);

  await git(originPath, ["checkout", "other"]);
  await writeFile(join(originPath, "file.txt"), "other change\n");
  await git(originPath, ["add", "-A"]);
  await git(originPath, ["commit", "-m", "other change"]);
  await git(originPath, ["checkout", "main"]);

  await writeFile(join(workspacePath, "file.txt"), "workspace change\n");
  const statusBefore = await git(workspacePath, ["status", "--porcelain"]);
  const refsBefore = await git(workspacePath, [
    "for-each-ref",
    "--format=%(refname)%09%(objectname)",
  ]);

  const result = await syncWorkspace(bench.deps, workspaceId);
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    return;
  }
  expect(result.value.reference).toBe("refs/remotes/origin/main");
  expect(result.value.commit).toBe(newMain);
  expect(result.value.missing).toEqual({ kind: "success", value: 1 });

  const refsAfter = await git(workspacePath, [
    "for-each-ref",
    "--format=%(refname)%09%(objectname)",
  ]);
  const before = new Map(
    refsBefore
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        const [name = "", commit = ""] = line.split("\t");
        return [name, commit] as const;
      }),
  );
  const after = new Map(
    refsAfter
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        const [name = "", commit = ""] = line.split("\t");
        return [name, commit] as const;
      }),
  );
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (name) => before.get(name) !== after.get(name),
  );
  expect(changed).toEqual(["refs/remotes/origin/main"]);
  expect(after.get("refs/remotes/origin/main")).toBe(newMain);
  expect(await git(workspacePath, ["status", "--porcelain"])).toBe(statusBefore);
});

test("GIT-24: a failed refresh gives the cause and the age", async () => {
  const setup = await makeSyncSetup({ workspace: "clone", ageMs: 600000 });
  const { bench, originPath, workspaceId } = setup;
  const movedAside = `${originPath}.away`;
  await rename(originPath, movedAside);
  cleanupPaths.push(movedAside);

  const originalRefresher = bench.deps.refresher;
  let refreshMessage = "";
  bench.deps.refresher = {
    refresh: async (projectId) => {
      const result = await originalRefresher.refresh(projectId);
      if (result.kind !== "success") {
        refreshMessage = result.message;
      }
      return result;
    },
    baseForStart: (projectId, branch) => originalRefresher.baseForStart(projectId, branch),
    start: () => originalRefresher.start(),
    stop: () => originalRefresher.stop(),
  };

  const result = await syncWorkspace(bench.deps, workspaceId);
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    return;
  }
  expect(refreshMessage).not.toBe("");
  expect(result.value.refreshed).toEqual({
    ok: false,
    cause: refreshMessage,
    ageMs: 600000,
  });
});

test("GIT-24: a count that git cannot make is not known", async () => {
  const setup = await makeSyncSetup({ workspace: "empty" });
  const { bench, workspaceId } = setup;
  const result = await syncWorkspace(bench.deps, workspaceId);
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    return;
  }
  expect(result.value.missing.kind).toBe("unknown");
});
