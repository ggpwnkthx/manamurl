import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RepositoryInit } from "../shared/link/catalog";
import { realEnvironment } from "../testing/isolation";
import { initRepository } from "./repository-init";

type GitAnswer = { code: number; stdout: string; stderr: string };

async function runGit(cwd: string, args: string[]): Promise<GitAnswer> {
  const child = Bun.spawn(["git", ...args], {
    cwd,
    env: { ...process.env, ...realEnvironment },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { code, stdout: stdout.trim(), stderr: stderr.trim() };
}

async function gitOk(cwd: string, args: string[]): Promise<string> {
  const answer = await runGit(cwd, args);
  if (answer.code !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${answer.stderr}`);
  }
  return answer.stdout;
}

async function makeSource(parent: string): Promise<{ source: string; base: string }> {
  const work = join(parent, "work");
  const source = join(parent, "source");
  await mkdir(work);
  await gitOk(work, ["init", "-b", "main"]);
  await gitOk(work, ["config", "user.name", "Test Author"]);
  await gitOk(work, ["config", "user.email", "test@example.org"]);
  const commits: string[] = [];
  for (const text of ["one", "two", "three"]) {
    await writeFile(join(work, "a.txt"), text);
    await gitOk(work, ["add", "a.txt"]);
    await gitOk(work, ["commit", "-m", `commit ${text}`]);
    commits.push(await gitOk(work, ["rev-parse", "HEAD"]));
  }
  await gitOk(parent, ["clone", "--bare", work, source]);
  const second = commits[1];
  if (second === undefined) {
    throw new Error("the source has no second commit");
  }
  return { source, base: second };
}

function inputFor(base: string): RepositoryInit {
  return {
    branch: "manamurl/demo",
    base,
    mainBranch: "main",
    authorName: "Ada",
    authorEmail: "ada@example.org",
  };
}

test("GIT-21: the branch starts at the base commit", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-repo-init-branch-"));
  try {
    const { source, base } = await makeSource(parent);
    const root = join(parent, "root");
    await mkdir(root);

    const result = await initRepository({ root, source }, inputFor(base));
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value).toEqual({ head: base, made: true });
    }
    expect(await gitOk(root, ["symbolic-ref", "HEAD"])).toBe("refs/heads/manamurl/demo");
    expect(await gitOk(root, ["rev-parse", "HEAD"])).toBe(base);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("GIT-22: a new commit has the author of the person", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-repo-init-author-"));
  try {
    const { source, base } = await makeSource(parent);
    const root = join(parent, "root");
    await mkdir(root);

    const result = await initRepository({ root, source }, inputFor(base));
    expect(result.kind).toBe("success");
    await gitOk(root, ["commit", "--allow-empty", "-m", "author check"]);
    expect(await gitOk(root, ["log", "-1", "--format=%an <%ae>"])).toBe("Ada <ada@example.org>");
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("LFC-24: a complete checkout stays", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-repo-init-complete-"));
  try {
    const { source, base } = await makeSource(parent);
    const root = join(parent, "root");
    await mkdir(root);
    const input = inputFor(base);
    const first = await initRepository({ root, source }, input);
    expect(first.kind).toBe("success");
    await writeFile(join(root, "a.txt"), "changed");

    const second = await initRepository({ root, source }, input);
    expect(second.kind).toBe("success");
    if (second.kind === "success") {
      expect(second.value.made).toBe(false);
      expect(second.value.head).toBe(base);
    }
    expect(await readFile(join(root, "a.txt"), "utf8")).toBe("changed");
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("LFC-24: an incomplete checkout is made again", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-repo-init-incomplete-"));
  try {
    const { source, base } = await makeSource(parent);
    const root = join(parent, "root");
    await mkdir(root);
    const input = inputFor(base);
    const first = await initRepository({ root, source }, input);
    expect(first.kind).toBe("success");
    const mark = join(root, ".git", "manamurl-checkout-open");
    await writeFile(mark, "");
    await unlink(join(root, "a.txt"));

    const second = await initRepository({ root, source }, input);
    expect(second.kind).toBe("success");
    if (second.kind === "success") {
      expect(second.value.made).toBe(true);
    }
    expect(await gitOk(root, ["status", "--porcelain"])).toBe("");
    expect(existsSync(mark)).toBe(false);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("GIT-21: files without a repository are not deleted", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-repo-init-files-"));
  try {
    const { source, base } = await makeSource(parent);
    const root = join(parent, "root");
    await mkdir(root);
    await writeFile(join(root, "x.txt"), "keep");

    const result = await initRepository({ root, source }, inputFor(base));
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("git_failed");
    }
    expect(await readFile(join(root, "x.txt"), "utf8")).toBe("keep");
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("GIT-21: an absent base commit is refused", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-repo-init-base-"));
  try {
    const { source } = await makeSource(parent);
    const root = join(parent, "root");
    await mkdir(root);

    const result = await initRepository(
      { root, source },
      inputFor("0123456789012345678901234567890123456789"),
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("base_absent");
    }
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("GIT-21: a value that git would read as an option is refused", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-repo-init-option-"));
  try {
    const { source, base } = await makeSource(parent);
    const root = join(parent, "root");
    await mkdir(root);

    const branchResult = await initRepository(
      { root, source },
      { ...inputFor(base), branch: "--orphan" },
    );
    expect(branchResult.kind).toBe("failure");
    if (branchResult.kind === "failure") {
      expect(branchResult.reason).toBe("git_failed");
    }
    expect(existsSync(join(root, ".git"))).toBe(false);
    expect(await readdir(root)).toEqual([]);

    const baseResult = await initRepository({ root, source }, inputFor("--all"));
    expect(baseResult.kind).toBe("failure");
    if (baseResult.kind === "failure") {
      expect(baseResult.reason).toBe("base_absent");
    }
    expect(await readdir(root)).toEqual([]);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
