import { expect, test } from "bun:test";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { makeGitRepository } from "../../testing/git-repository";
import { runProgram } from "../../testing/run-program";
import { fetchOrigin, makeMirror } from "./mirror";
import { keepBase, readRef, takeCommits, workspaceRef } from "./workspace-refs";

async function git(
  directory: string,
  arguments_: string[],
  stdin?: string,
): Promise<{ stdout: string; stderr: string }> {
  const result = await runProgram(["git", "-C", directory, ...arguments_], {
    ...(stdin === undefined ? {} : { stdin }),
  });
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  if (result.value.exitCode !== 0) {
    throw new Error(result.value.stderr);
  }
  return { stdout: result.value.stdout, stderr: result.value.stderr };
}

async function makeOrigin(files: Record<string, string>): Promise<{ path: string; head: string }> {
  const result = await makeGitRepository(files);
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

function encodeTreeEntry(prefix: string, shaHex: string): string {
  const raw = Buffer.from(shaHex, "hex");
  const decoded = new TextDecoder("utf-8", { fatal: true }).decode(raw);
  return `${prefix}${decoded}`;
}

function gitObjectSha(type: string, content: Uint8Array): string {
  const header = new TextEncoder().encode(`${type} ${content.length}\0`);
  const hasher = new Bun.CryptoHasher("sha1");
  hasher.update(header);
  hasher.update(content);
  return hasher.digest("hex");
}

function isUtf8(bytes: Uint8Array): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

async function writeValidTree(repository: string, blobSha: string): Promise<string> {
  const blobBytes = Buffer.from(blobSha, "hex");
  for (let index = 0; ; index += 1) {
    const name = `f${index}`;
    const prefix = new TextEncoder().encode(`100644 ${name}\0`);
    const entry = new Uint8Array(prefix.length + blobBytes.length);
    entry.set(prefix, 0);
    entry.set(blobBytes, prefix.length);
    const shaHex = gitObjectSha("tree", entry);
    if (isUtf8(Buffer.from(shaHex, "hex"))) {
      const { stdout } = await git(repository, ["mktree"], `100644 blob ${blobSha}\t${name}\n`);
      return stdout.trim();
    }
  }
}

async function writeObject(repository: string, type: string, content: string): Promise<string> {
  const { stdout } = await git(
    repository,
    ["hash-object", "-t", type, "--literally", "-w", "--stdin"],
    content,
  );
  return stdout.trim();
}

test("GIT-5: a base commit stays after the branch was replaced", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-workspace-refs-test-"));
  let originPath: string | undefined;
  try {
    const origin = await makeOrigin({ "a.txt": "a\n" });
    originPath = origin.path;
    const mirror = join(base, "mirror");
    expect(await makeMirror(systemClock, mirror, origin.path)).toEqual({
      kind: "success",
      value: true,
    });
    const workspaceId = "abc123";
    const oldCommit = origin.head;
    expect(await keepBase(systemClock, mirror, workspaceId, oldCommit)).toEqual({
      kind: "success",
      value: true,
    });

    await writeFile(join(origin.path, "a.txt"), "changed\n");
    await git(origin.path, ["add", "a.txt"]);
    await git(origin.path, ["commit", "--amend", "--no-edit"]);
    const newCommit = (await git(origin.path, ["rev-parse", "HEAD"])).stdout.trim();
    expect(newCommit).not.toBe(oldCommit);
    expect(await fetchOrigin(systemClock, mirror, origin.path)).toEqual({
      kind: "success",
      value: true,
    });

    await git(mirror, ["reflog", "expire", "--expire=now", "--all"]);
    await git(mirror, ["gc", "--prune=now"]);
    const type = await git(mirror, ["cat-file", "-t", oldCommit]);
    expect(type.stdout.trim()).toBe("commit");
  } finally {
    if (originPath !== undefined) {
      await rm(originPath, { recursive: true, force: true });
    }
    await rm(base, { recursive: true, force: true });
  }
});

test("GIT-5: a base commit is not replaced", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-workspace-refs-test-"));
  let originPath: string | undefined;
  try {
    const origin = await makeOrigin({ "a.txt": "a\n" });
    originPath = origin.path;
    const mirror = join(base, "mirror");
    expect(await makeMirror(systemClock, mirror, origin.path)).toEqual({
      kind: "success",
      value: true,
    });
    const workspaceId = "abc123";
    const first = origin.head;
    await writeFile(join(origin.path, "a.txt"), "changed\n");
    await git(origin.path, ["add", "a.txt"]);
    await git(origin.path, ["commit", "--amend", "--no-edit"]);
    const second = (await git(origin.path, ["rev-parse", "HEAD"])).stdout.trim();
    expect(second).not.toBe(first);

    expect(await keepBase(systemClock, mirror, workspaceId, first)).toEqual({
      kind: "success",
      value: true,
    });
    expect(await keepBase(systemClock, mirror, workspaceId, second)).toEqual({
      kind: "failure",
      reason: "base_is_different",
      message: "The workspace has a different base commit in the mirror.",
    });
    expect(await readRef(systemClock, mirror, workspaceRef(workspaceId, "base"))).toEqual({
      kind: "success",
      value: { found: true, item: first },
    });
    expect(await keepBase(systemClock, mirror, workspaceId, first)).toEqual({
      kind: "success",
      value: true,
    });
  } finally {
    if (originPath !== undefined) {
      await rm(originPath, { recursive: true, force: true });
    }
    await rm(base, { recursive: true, force: true });
  }
});

test("GIT-9: only objects and references come from a workspace", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-workspace-refs-test-"));
  let originPath: string | undefined;
  try {
    const origin = await makeOrigin({ "a.txt": "a\n" });
    originPath = origin.path;
    const mirror = join(base, "mirror");
    expect(await makeMirror(systemClock, mirror, origin.path)).toEqual({
      kind: "success",
      value: true,
    });
    const workspaceId = "abc123";

    await git(origin.path, ["config", "core.hooksPath", join(origin.path, "hooks")]);
    await git(origin.path, ["remote", "add", "x", join(base, "other.git")]);
    await git(origin.path, ["tag", "t1"]);
    await mkdir(join(origin.path, "hooks"), { recursive: true });
    const hook = join(origin.path, "hooks", "post-checkout");
    await writeFile(hook, "#!/bin/sh\nexit 1\n");
    await chmod(hook, 0o755);
    await writeFile(join(origin.path, "b.txt"), "b\n");
    await git(origin.path, ["add", "b.txt"]);
    await git(origin.path, ["commit", "-m", "second"]);
    const sourceHead = (await git(origin.path, ["rev-parse", "HEAD"])).stdout.trim();

    const configPath = join(mirror, "config");
    const configBefore = await readFile(configPath);
    const refsBefore = (await git(mirror, ["for-each-ref", "--format=%(refname)"])).stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");

    const result = await takeCommits(
      systemClock,
      mirror,
      workspaceId,
      { kind: "directory", path: origin.path },
      "main",
    );
    expect(result).toEqual({ kind: "success", value: { commit: sourceHead } });
    expect(await readFile(configPath)).toEqual(configBefore);

    const refsAfter = (await git(mirror, ["for-each-ref", "--format=%(refname)"])).stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const newRefs = refsAfter.filter((ref) => !refsBefore.includes(ref));
    expect(newRefs).toEqual([workspaceRef(workspaceId, "head")]);
  } finally {
    if (originPath !== undefined) {
      await rm(originPath, { recursive: true, force: true });
    }
    await rm(base, { recursive: true, force: true });
  }
});

test("GIT-6: an incorrect object does not come from a workspace", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-workspace-refs-test-"));
  let originPath: string | undefined;
  try {
    const origin = await makeOrigin({ "a.txt": "a\n" });
    originPath = origin.path;
    const mirror = join(base, "mirror");
    expect(await makeMirror(systemClock, mirror, origin.path)).toEqual({
      kind: "success",
      value: true,
    });
    const workspaceId = "abc123";

    const blob = await writeObject(origin.path, "blob", "target\n");
    const targetTree = await writeValidTree(origin.path, blob);
    const badTree = await writeObject(
      origin.path,
      "tree",
      encodeTreeEntry("40000 .git\0", targetTree),
    );
    const badCommit = await writeObject(
      origin.path,
      "commit",
      `tree ${badTree}\nauthor Manamurl Test <test@example.invalid> 1700000000 +0000\ncommitter Manamurl Test <test@example.invalid> 1700000000 +0000\n\nbad tree\n`,
    );
    await git(origin.path, ["update-ref", "refs/heads/bad", badCommit]);

    const result = await takeCommits(
      systemClock,
      mirror,
      workspaceId,
      { kind: "directory", path: origin.path },
      "bad",
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("git_refused");
    }
    expect(await readRef(systemClock, mirror, workspaceRef(workspaceId, "head"))).toEqual({
      kind: "success",
      value: { found: false },
    });
    const cat = await runProgram(["git", "-C", mirror, "cat-file", "-e", badCommit]);
    expect(cat.kind).toBe("success");
    if (cat.kind === "success") {
      expect([1, 128]).toContain(cat.value.exitCode);
    }
  } finally {
    if (originPath !== undefined) {
      await rm(originPath, { recursive: true, force: true });
    }
    await rm(base, { recursive: true, force: true });
  }
});

test("GIT-9: a source that ends leaves the old reference", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-workspace-refs-test-"));
  let originPath: string | undefined;
  try {
    const origin = await makeOrigin({ "a.txt": "a\n" });
    originPath = origin.path;
    const mirror = join(base, "mirror");
    expect(await makeMirror(systemClock, mirror, origin.path)).toEqual({
      kind: "success",
      value: true,
    });
    const workspaceId = "abc123";

    const first = await takeCommits(
      systemClock,
      mirror,
      workspaceId,
      { kind: "directory", path: origin.path },
      "main",
    );
    expect(first).toEqual({ kind: "success", value: { commit: origin.head } });

    await rm(origin.path, { recursive: true, force: true });
    const second = await takeCommits(
      systemClock,
      mirror,
      workspaceId,
      { kind: "directory", path: origin.path },
      "main",
    );
    expect(second.kind).not.toBe("success");
    expect(await readRef(systemClock, mirror, workspaceRef(workspaceId, "head"))).toEqual({
      kind: "success",
      value: { found: true, item: origin.head },
    });
  } finally {
    if (originPath !== undefined) {
      await rm(originPath, { recursive: true, force: true });
    }
    await rm(base, { recursive: true, force: true });
  }
});
