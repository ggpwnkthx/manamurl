import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { makeGitRepository } from "../../testing/git-repository";
import { runProgram } from "../../testing/run-program";
import { TestClock } from "../../testing/test-clock";
import { runGit } from "./run-git";

async function repository(): Promise<{ path: string; head: string }> {
  const result = await makeGitRepository({ "file.txt": "hello\n" });
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

test("GIT-53: a hook of the person does not start", async () => {
  const repo = await repository();
  const hookArea = await mkdtemp(join(tmpdir(), "manamurl-hook-"));
  const previousConfigGlobal = process.env.GIT_CONFIG_GLOBAL;
  try {
    const hooksPath = join(hookArea, "hooks");
    const ranPath = join(hookArea, "ran");
    const configPath = join(hookArea, "gitconfig");
    await mkdir(hooksPath, { recursive: true });
    await writeFile(configPath, `[core]\n\thooksPath = ${hooksPath}\n`);
    const hookPath = join(hooksPath, "reference-transaction");
    await writeFile(hookPath, `#!/bin/sh\nprintf ran > "${ranPath}"\n`);
    await chmod(hookPath, 0o755);
    process.env.GIT_CONFIG_GLOBAL = configPath;

    const clock = new TestClock(0);
    const first = await runGit(clock, {
      directory: repo.path,
      args: ["update-ref", "refs/heads/q", "HEAD"],
    });
    expect(first.kind).toBe("success");
    if (first.kind === "success") {
      expect(first.value.exitCode).toBe(0);
    }
    expect(existsSync(ranPath)).toBe(false);

    const second = await runProgram(
      ["git", "-C", repo.path, "update-ref", "refs/heads/q", "HEAD"],
      { env: { GIT_CONFIG_GLOBAL: configPath } },
    );
    expect(second.kind).toBe("success");
    if (second.kind === "success") {
      expect(second.value.exitCode).toBe(0);
    }
    expect(existsSync(ranPath)).toBe(true);
  } finally {
    if (previousConfigGlobal === undefined) {
      delete process.env.GIT_CONFIG_GLOBAL;
    } else {
      process.env.GIT_CONFIG_GLOBAL = previousConfigGlobal;
    }
    await rm(hookArea, { recursive: true, force: true });
    await rm(repo.path, { recursive: true, force: true });
  }
});

test("GIT-8: git gets no variable that leads to a different repository", async () => {
  const repo = await repository();
  const previousGitDir = process.env.GIT_DIR;
  try {
    process.env.GIT_DIR = "/nonexistent";
    const result = await runGit(new TestClock(0), {
      directory: repo.path,
      args: ["rev-parse", "--absolute-git-dir"],
    });
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      return;
    }
    expect(result.value.exitCode).toBe(0);
    expect(new TextDecoder().decode(result.value.stdout).trim()).toBe(join(repo.path, ".git"));
  } finally {
    if (previousGitDir === undefined) {
      delete process.env.GIT_DIR;
    } else {
      process.env.GIT_DIR = previousGitDir;
    }
    await rm(repo.path, { recursive: true, force: true });
  }
});

test("GIT-8: a protocol that starts a program is refused", async () => {
  const result = await runGit(new TestClock(0), {
    args: ["ls-remote", "ext::sh -c id"],
  });
  expect(result.kind).toBe("failure");
  if (result.kind !== "failure") {
    return;
  }
  expect(result.reason).toBe("git_refused");
  expect(result.externalText ?? "").toContain("transport 'ext' not allowed");
});

test("ENG-1: a git command has one of three results", async () => {
  const repo = await repository();
  const empty = await mkdtemp(join(tmpdir(), "manamurl-empty-"));
  try {
    const clock = new TestClock(0);

    const good = await runGit(clock, { args: ["ls-remote", repo.path] });
    expect(good.kind).toBe("success");
    if (good.kind === "success") {
      expect(good.value.exitCode).toBe(0);
    }

    const refused = await runGit(clock, { args: ["ls-remote", empty] });
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("git_refused");
    }

    const lost = await runGit(clock, { args: ["ls-remote", "http://127.0.0.1:9/x"] });
    expect(lost.kind).toBe("unknown");
    if (lost.kind === "unknown") {
      expect(lost.cause).toBe("connection_lost");
    }
  } finally {
    await rm(empty, { recursive: true, force: true });
    await rm(repo.path, { recursive: true, force: true });
  }
});

test("GIT-8: git does not wait for an answer of a person", async () => {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      return new Response("", {
        status: 401,
        headers: { "WWW-Authenticate": 'Basic realm="x"' },
      });
    },
  });
  try {
    const started = systemClock.now();
    const result = await runGit(systemClock, {
      args: ["ls-remote", `http://127.0.0.1:${server.port}/x`],
    });
    const elapsed = systemClock.now() - started;
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("git_refused");
    }
    expect(elapsed).toBeLessThan(5000);
  } finally {
    await server.stop(true);
  }
});
