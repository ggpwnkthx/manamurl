import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { controllerFiles } from "../../src/controller/data-model/controller-files";
import { listBranches } from "../../src/controller/git-flow/mirror";
import { keepBase, takeCommits } from "../../src/controller/git-flow/workspace-refs";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { projectKind } from "../../src/shared/records/projects";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";
import { type GitServer, startGitServer } from "../../src/testing/git-server";
import { runProgram } from "../../src/testing/run-program";

const CHILD_SCRIPT = join(import.meta.dir, "..", "..", "src", "testing", "project-child.ts");

function requireSuccess<T, R extends string>(
  result:
    | { kind: "success"; value: T }
    | { kind: "failure"; reason: R; message: string }
    | { kind: "unknown"; cause: string; message: string },
  what: string,
): T {
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
      throw new Error(`${what} failed with ${result.reason}: ${result.message}`);
    case "unknown":
      throw new Error(`${what} is unknown with ${result.cause}: ${result.message}`);
    default:
      return assertNever(result);
  }
}

async function waitFor(condition: () => boolean, timeoutMs: number, what: string): Promise<void> {
  const deadline = systemClock.now() + timeoutMs;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error(`${what} did not happen in ${timeoutMs} ms`);
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

function watchStream(stream: ReadableStream<Uint8Array>): {
  text: () => string;
  done: Promise<void>;
} {
  const decoder = new TextDecoder();
  let text = "";
  const done = (async () => {
    const reader = stream.getReader();
    try {
      for (;;) {
        const { done: finished, value } = await reader.read();
        if (finished) {
          return;
        }
        if (value !== undefined) {
          text += decoder.decode(value, { stream: true });
        }
      }
    } finally {
      reader.releaseLock();
    }
  })();
  return { text: () => text, done };
}

async function runGit(path: string, args: string[]): Promise<void> {
  const result = await runProgram(["git", "-C", path, ...args]);
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    return;
  }
  expect(result.value.exitCode).toBe(0);
}

async function sha256List(root: string): Promise<string[]> {
  const files: { path: string; hash: string }[] = [];
  const walk = async (directory: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const full = join(directory, entry.name);
      const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) {
        await walk(full, relative);
      } else if (entry.isFile()) {
        const contents = await readFile(full);
        files.push({
          path: relative,
          hash: createHash("sha256").update(contents).digest("hex"),
        });
      }
    }
  };
  await walk(root, "");
  files.sort((left, right) => left.path.localeCompare(right.path));
  return files.map((file) => file.hash);
}

async function installHook(repoPath: string, name: string, marker: string): Promise<void> {
  const path = join(repoPath, ".git", "hooks", name);
  // A git without its template files makes no directory `hooks` at `git init`.
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `#!/bin/sh\ntouch '${marker}'\n`);
  await chmod(path, 0o755);
}

async function installSettingProgram(
  programsDirectory: string,
  name: string,
  marker: string,
): Promise<string> {
  const path = join(programsDirectory, name);
  await writeFile(path, `#!/bin/sh\ntouch '${marker}'\ncat >/dev/null 2>/dev/null || true\n`);
  await chmod(path, 0o755);
  return path;
}

forEachTarget("projects", () => {
  test("GIT-7 GIT-8: no program of a repository runs on this machine", async () => {
    const testDirectory = await mkdtemp(join(tmpdir(), "manamurl-projects-e2e-"));
    const home = join(testDirectory, "home");
    const ran = join(testDirectory, "ran");
    const programsDirectory = join(testDirectory, "programs");
    const clonePath = join(testDirectory, "clone.git");
    let repoPath: string | undefined;
    let controller: Controller | undefined;
    try {
      await mkdir(home, { recursive: true });
      await mkdir(ran, { recursive: true });
      await mkdir(programsDirectory, { recursive: true });
      const made = await makeGitRepository({
        ".gitattributes": "* filter=x\n",
        "file.txt": "hello\n",
      });
      const repo = requireSuccess(made, "the git repository");
      repoPath = repo.path;

      for (const hook of [
        "reference-transaction",
        "pre-receive",
        "update",
        "post-update",
        "post-checkout",
        "pre-auto-gc",
        "pre-push",
      ]) {
        await installHook(repo.path, hook, join(ran, `hook-${hook}`));
      }

      const settings: Array<[string, string]> = [
        [
          "core.fsmonitor",
          await installSettingProgram(
            programsDirectory,
            "fsmonitor",
            join(ran, "setting-fsmonitor"),
          ),
        ],
        [
          "uploadpack.packObjectsHook",
          await installSettingProgram(
            programsDirectory,
            "upload-pack",
            join(ran, "setting-upload-pack"),
          ),
        ],
        [
          "diff.external",
          await installSettingProgram(programsDirectory, "diff", join(ran, "setting-diff")),
        ],
        [
          "filter.x.smudge",
          await installSettingProgram(programsDirectory, "smudge", join(ran, "setting-smudge")),
        ],
      ];
      for (const [key, value] of settings) {
        await runGit(repo.path, ["config", key, value]);
      }

      const before = await sha256List(repo.path);

      const started = await startController({
        env: { ...process.env, MANAMURL_HOME: home },
        clock: systemClock,
        ids: systemIdSource,
      });
      const running = requireSuccess(started, "the start of the controller");
      controller = running;

      const added = requireSuccess(
        await running.projects.add({ kind: "person" }, { source: repo.path }),
        "the addition of the project",
      );
      const id = added.id;
      const mirror = controllerFiles(running.directories).mirror(id);
      requireSuccess(await running.refresher.refresh(id), "the refresh of the project");
      requireSuccess(
        await keepBase(systemClock, mirror, "workspace1", repo.head),
        "the base commit",
      );
      requireSuccess(
        await takeCommits(
          systemClock,
          mirror,
          "workspace1",
          { kind: "directory", path: repo.path },
          "main",
        ),
        "taking commits",
      );

      const cloned = await runProgram(["git", "clone", "--mirror", repo.path, clonePath]);
      expect(cloned.kind).toBe("success");
      if (cloned.kind === "success") {
        expect(cloned.value.exitCode).toBe(0);
      }
      requireSuccess(
        await running.projects.setSource({ kind: "person" }, id, clonePath),
        "the change of the source address",
      );

      expect(await readdir(ran)).toEqual([]);
      expect(await sha256List(repo.path)).toEqual(before);
    } finally {
      if (controller !== undefined) {
        await controller.stop();
      }
      if (repoPath !== undefined) {
        await rm(repoPath, { recursive: true, force: true });
      }
      await rm(testDirectory, { recursive: true, force: true });
    }
  });

  test("PRJ-4: a project is there after a new start of the controller", async () => {
    const testDirectory = await mkdtemp(join(tmpdir(), "manamurl-projects-e2e-"));
    const home = join(testDirectory, "home");
    let repoPath: string | undefined;
    let child: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
    let output: { text: () => string; done: Promise<void> } | undefined;
    let controller: Controller | undefined;
    try {
      await mkdir(home, { recursive: true });
      const made = await makeGitRepository({ "file.txt": "hello\n" });
      const repo = requireSuccess(made, "the git repository");
      repoPath = repo.path;

      child = Bun.spawn(["bun", CHILD_SCRIPT, repo.path], {
        env: { ...process.env, MANAMURL_HOME: home },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
      output = watchStream(child.stdout);

      await waitFor(() => /\n?ADDED \S+/.test(output?.text() ?? ""), 30000, "ADDED from the child");
      const text = output.text();
      expect(text).toContain("READY");
      expect(text.indexOf("READY")).toBeLessThan(text.indexOf("ADDED"));
      const match = /ADDED (\S+)/.exec(text);
      expect(match).not.toBeNull();
      if (match === null || match[1] === undefined) {
        return;
      }
      const id = match[1];

      child.kill("SIGTERM");
      expect(await child.exited).toBe(0);
      await output.done;

      const started = await startController({
        env: { ...process.env, MANAMURL_HOME: home },
        clock: systemClock,
        ids: systemIdSource,
      });
      const running = requireSuccess(started, "the new start of the controller");
      controller = running;

      const records = running.store.list(projectKind);
      expect(records).toHaveLength(1);
      const project = records[0]?.value;
      expect(project?.id).toBe(id);
      expect(project?.source).toBe(repo.path);

      const problems = await running.projects.problems(id);
      expect(problems.kind).toBe("success");

      const mirror = controllerFiles(running.directories).mirror(id);
      const branches = requireSuccess(
        await listBranches(systemClock, mirror),
        "the branches of the mirror",
      );
      expect(branches.map((branch) => branch.name)).toContain("main");
    } finally {
      if (child !== undefined) {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGTERM");
        }
        await child.exited;
      }
      if (output !== undefined) {
        await output.done;
      }
      if (controller !== undefined) {
        await controller.stop();
      }
      if (repoPath !== undefined) {
        await rm(repoPath, { recursive: true, force: true });
      }
      await rm(testDirectory, { recursive: true, force: true });
    }
  });

  test("PRJ-5: a controller that ends during the first copy leaves nothing", async () => {
    const testDirectory = await mkdtemp(join(tmpdir(), "manamurl-projects-e2e-"));
    const home = join(testDirectory, "home");
    let repoPath: string | undefined;
    let server: GitServer | undefined;
    let child: Bun.Subprocess<"ignore", "ignore", "ignore"> | undefined;
    let controller: Controller | undefined;
    try {
      await mkdir(home, { recursive: true });
      const made = await makeGitRepository({ "file.txt": "hello\n" });
      const repo = requireSuccess(made, "the git repository");
      repoPath = repo.path;

      server = await startGitServer(dirname(repo.path));
      server.setMode("hang");
      const source = server.url(basename(repo.path));

      child = Bun.spawn(["bun", CHILD_SCRIPT, source], {
        env: { ...process.env, MANAMURL_HOME: home },
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
      });

      const runningServer = server;
      await waitFor(() => runningServer.hanging() === 1, 30000, "the first copy to hang");
      child.kill("SIGKILL");
      await child.exited;
      await runningServer.stop();
      server = undefined;

      const started = await startController({
        env: { ...process.env, MANAMURL_HOME: home },
        clock: systemClock,
        ids: systemIdSource,
      });
      const running = requireSuccess(started, "the start of the controller");
      controller = running;

      expect(running.store.list(projectKind)).toEqual([]);
      const mirrorsDirectory = dirname(controllerFiles(running.directories).mirror("placeholder"));
      expect(await readdir(mirrorsDirectory)).toEqual([]);
    } finally {
      if (child !== undefined) {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
        }
        await child.exited;
      }
      if (server !== undefined) {
        await server.stop();
      }
      if (controller !== undefined) {
        await controller.stop();
      }
      if (repoPath !== undefined) {
        await rm(repoPath, { recursive: true, force: true });
      }
      await rm(testDirectory, { recursive: true, force: true });
    }
  });
});
