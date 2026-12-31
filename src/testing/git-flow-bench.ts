import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Controller } from "../controller/components/start-controller";
import { openHostEngine } from "../controller/containers/host-engine";
import { controllerFiles } from "../controller/data-model/controller-files";
import { createWorkspaceRecord } from "../controller/data-model/create";
import { workspaceNames } from "../controller/data-model/object-names";
import { keepBase } from "../controller/git-flow/workspace-refs";
import type { IdSource } from "../shared/id-source";
import { failure, success } from "../shared/outcome";
import { hostKind } from "../shared/records/hosts";
import { makeExecEngine } from "./exec-engine";
import { realEnvironment } from "./isolation";
import { TestClock } from "./test-clock";
import { startTestController, type TestController } from "./test-controller";

export type GitFlowBench = {
  test: TestController;
  clock: TestClock;
  projectId: string;
  origin: string;
  mirror: string;
  workspaces: { id: string; directory: string }[];
  calls(): string[][];
  loseNext(): void;
  commit(files: Record<string, string>, n?: number): Promise<string>;
  stop(): Promise<void>;
};

class BenchIds implements IdSource {
  private next = 1;

  randomId(length: number): string {
    const bytes = this.randomBytes(Math.ceil(length / 2));
    let text = "";
    for (const byte of bytes) {
      text += byte.toString(16).padStart(2, "0");
    }
    return text.slice(0, length);
  }

  randomBytes(count: number): Uint8Array {
    const value = this.next;
    this.next += 1;
    const bytes = new Uint8Array(count);
    let rest = value;
    for (let index = 0; index < count && rest > 0; index += 1) {
      bytes[count - 1 - index] = rest % 256;
      rest = Math.floor(rest / 256);
    }
    return bytes;
  }
}

const BENCH_ENVIRONMENT = { ...process.env, ...realEnvironment };

async function runGit(args: readonly string[]): Promise<{ stdout: string; stderr: string }> {
  const child = Bun.spawn({
    cmd: ["git", ...args],
    env: BENCH_ENVIRONMENT,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed with exit code ${exitCode}: ${stderr}`);
  }
  return { stdout, stderr };
}

async function makeDefaultOrigin(root: string): Promise<string> {
  const origin = join(root, "origin.git");
  await runGit(["init", "--bare", origin]);
  await runGit(["-C", origin, "symbolic-ref", "HEAD", "refs/heads/main"]);
  const seed = join(root, "seed");
  await mkdir(seed);
  await runGit(["-C", seed, "init"]);
  await runGit(["-C", seed, "symbolic-ref", "HEAD", "refs/heads/main"]);
  await writeFile(join(seed, "README.md"), "hello\n");
  await runGit(["-C", seed, "add", "--all"]);
  await runGit([
    "-C",
    seed,
    "-c",
    "user.name=Manamurl Test",
    "-c",
    "user.email=test@manamurl.invalid",
    "commit",
    "--no-verify",
    "-m",
    "initial commit",
  ]);
  await runGit(["-C", seed, "remote", "add", "origin", origin]);
  await runGit(["-C", seed, "push", "origin", "main"]);
  return origin;
}

export async function startGitFlowBench(options?: {
  origin?: string;
  workspaces?: number;
}): Promise<GitFlowBench> {
  const root = await mkdtemp(join(tmpdir(), "manamurl-git-flow-bench-"));
  let test: TestController | undefined;
  let engine: Awaited<ReturnType<typeof makeExecEngine>> | undefined;
  try {
    const clock = new TestClock(1700000000000);
    const home = join(root, "home");
    const origin = options?.origin === undefined ? await makeDefaultOrigin(root) : options.origin;
    const startedTest = await startTestController({
      home,
      clock,
      ids: new BenchIds(),
    });
    test = startedTest;
    const controller: Controller = startedTest.controller;

    const added = await controller.projects.add({ kind: "person" }, { source: origin });
    if (added.kind !== "success") {
      throw new Error(`the project was not added: ${added.message}`);
    }
    const projectId = added.value.id;
    const mirror = controllerFiles(controller.directories).mirror(projectId);
    const baseCommit = (await runGit(["-C", origin, "rev-parse", "refs/heads/main"])).stdout.trim();

    const count = options?.workspaces ?? 1;
    const records: { id: string; directory: string }[] = [];
    for (let index = 0; index < count; index += 1) {
      const name = `workspace-${index + 1}`;
      const branch = `manamurl/${name}`;
      const created = await createWorkspaceRecord(controller.store, controller.ids, {
        name,
        projectId,
        hostId: "local",
        state: "running",
        role: "independent",
        agentStartMark: "none",
        branch,
        baseCommit,
        startSettings: {},
        archived: false,
        pinned: false,
      });
      if (created.kind !== "success") {
        throw new Error(`the workspace record was not created: ${created.message}`);
      }
      const workspaceId = created.value.id;
      const kept = await keepBase(clock, mirror, workspaceId, baseCommit);
      if (kept.kind !== "success") {
        throw new Error(`the base commit was not kept: ${kept.message}`);
      }
      const directory = join(root, name);
      await runGit(["clone", "--no-hardlinks", origin, directory]);
      await runGit(["-C", directory, "checkout", "-b", branch]);
      records.push({ id: workspaceId, directory });
    }

    const containers: Record<string, Record<string, string>> = {};
    for (const record of records) {
      containers[workspaceNames(record.id).main] = { "/workspace": record.directory };
    }
    const execEngine = await makeExecEngine(containers);
    engine = execEngine;
    const hostEngine = openHostEngine(execEngine.engine, {
      engine: execEngine.engine.kind,
      version: "test",
      architecture: "x86_64",
      seccomp: "not_known",
      appArmor: "not_known",
    });
    controller.lifecycle.hostOf = (hostId: string) => {
      const stored = controller.store.get(hostKind, [hostId]);
      if (!stored.found) {
        return failure("host_not_online", "The host is not online.");
      }
      return success({
        host: stored.item,
        access: execEngine.engine,
        engine: hostEngine,
        status: () => controller.hosts.status(hostId),
      });
    };

    let stopped = false;
    const bench: GitFlowBench = {
      test: startedTest,
      clock,
      projectId,
      origin,
      mirror,
      workspaces: records,
      calls: () => execEngine.calls(),
      loseNext: () => execEngine.loseNext("before"),
      async commit(files: Record<string, string>, n = 0): Promise<string> {
        const target = records[n];
        if (target === undefined) {
          throw new Error(`the bench has no workspace ${n}`);
        }
        for (const [path, contents] of Object.entries(files)) {
          const full = join(target.directory, path);
          await mkdir(dirname(full), { recursive: true });
          await writeFile(full, contents);
        }
        await runGit(["-C", target.directory, "add", "--all"]);
        await runGit([
          "-C",
          target.directory,
          "-c",
          "user.name=Manamurl Test",
          "-c",
          "user.email=test@manamurl.invalid",
          "commit",
          "--no-verify",
          "--allow-empty",
          "-m",
          "test commit",
        ]);
        return (await runGit(["-C", target.directory, "rev-parse", "HEAD"])).stdout.trim();
      },
      async stop(): Promise<void> {
        if (stopped) {
          return;
        }
        stopped = true;
        try {
          await startedTest.stop();
        } finally {
          try {
            await execEngine.remove();
          } finally {
            await rm(root, { recursive: true, force: true });
          }
        }
      },
    };
    return bench;
  } catch (error) {
    if (test !== undefined) {
      await test.stop();
    }
    if (engine !== undefined) {
      await engine.remove();
    }
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}
