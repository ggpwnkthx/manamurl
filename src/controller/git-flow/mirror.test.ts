import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { makeGitRepository } from "../../testing/git-repository";
import { type GitServer, startGitServer } from "../../testing/git-server";
import { runProgram } from "../../testing/run-program";
import { listBranches, makeMirror, readOrigin } from "./mirror";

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

async function setBranch(repository: string, name: string, commit: string): Promise<void> {
  await git(repository, ["update-ref", `refs/heads/${name}`, commit]);
}

async function listAllNames(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const names: string[] = [];
  for (const entry of entries) {
    names.push(entry.name);
    if (entry.isDirectory()) {
      names.push(...(await listAllNames(join(directory, entry.name))));
    }
  }
  return names;
}

async function exists(path: string): Promise<boolean> {
  try {
    await readdir(path);
    return true;
  } catch {
    return false;
  }
}

async function stopServer(server: GitServer | undefined): Promise<void> {
  if (server !== undefined) {
    await server.stop();
  }
}

test("GIT-7: a mirror has no working tree", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-mirror-test-"));
  let originPath: string | undefined;
  try {
    const origin = await makeOrigin({ "a.txt": "a\n" });
    originPath = origin.path;
    await git(origin.path, ["branch", "dev"]);
    await git(origin.path, ["tag", "v1"]);
    const originInfo = await readOrigin(systemClock, origin.path);
    expect(originInfo.kind).toBe("success");
    if (originInfo.kind === "success") {
      expect(originInfo.value.branches.sort()).toEqual(["dev", "main"]);
      expect(originInfo.value.defaultBranch).toEqual({ found: true, item: "main" });
    }

    const mirror = join(base, "mirror");
    const result = await makeMirror(systemClock, mirror, origin.path);
    expect(result).toEqual({ kind: "success", value: true });

    const refs = await git(mirror, ["for-each-ref", "--format=%(refname)"]);
    const names = refs.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "")
      .sort();
    expect(names).toEqual(["refs/heads/dev", "refs/heads/main", "refs/tags/v1"]);
    const bare = await git(mirror, ["rev-parse", "--is-bare-repository"]);
    expect(bare.stdout.trim()).toBe("true");
    expect(await listAllNames(mirror)).not.toContain("a.txt");
  } finally {
    if (originPath !== undefined) {
      await rm(originPath, { recursive: true, force: true });
    }
    await rm(base, { recursive: true, force: true });
  }
});

test("GIT-6: an incorrect object stops the copy", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-mirror-test-"));
  let originPath: string | undefined;
  try {
    const origin = await makeOrigin({ "a.txt": "a\n" });
    originPath = origin.path;
    const blob = await writeObject(origin.path, "blob", "target\n");
    const targetTree = await writeValidTree(origin.path, blob);
    const tree = await writeObject(
      origin.path,
      "tree",
      encodeTreeEntry("40000 .git\0", targetTree),
    );
    const commit = await writeObject(
      origin.path,
      "commit",
      `tree ${tree}\nauthor Manamurl Test <test@example.invalid> 1700000000 +0000\ncommitter Manamurl Test <test@example.invalid> 1700000000 +0000\n\nbad tree\n`,
    );
    await setBranch(origin.path, "bad", commit);

    const mirror = join(base, "mirror");
    const result = await makeMirror(systemClock, mirror, origin.path);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("git_refused");
    }
    expect(await exists(mirror)).toBe(false);
    expect(await exists(`${mirror}.new`)).toBe(false);
  } finally {
    if (originPath !== undefined) {
      await rm(originPath, { recursive: true, force: true });
    }
    await rm(base, { recursive: true, force: true });
  }
});

test("GIT-6: a repository with the three permitted errors is usable", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-mirror-test-"));
  let originPath: string | undefined;
  try {
    const origin = await makeOrigin({ "a.txt": "a\n" });
    originPath = origin.path;
    const baseTree = (await git(origin.path, ["rev-parse", "HEAD^{tree}"])).stdout.trim();

    const timeZoneCommit = await writeObject(
      origin.path,
      "commit",
      `tree ${baseTree}\nauthor Manamurl Test <test@example.invalid> 1700000000 +051800\ncommitter Manamurl Test <test@example.invalid> 1700000000 +051800\n\nbad time zone\n`,
    );
    const spaceCommit = await writeObject(
      origin.path,
      "commit",
      `tree ${baseTree}\nauthor A <a@b>1700000000 +0000\ncommitter A <a@b>1700000000 +0000\n\nmissing space\n`,
    );
    const blob = await writeObject(origin.path, "blob", "target\n");
    const targetTree = await writeValidTree(origin.path, blob);
    const paddedTree = await writeObject(
      origin.path,
      "tree",
      encodeTreeEntry("040000 dir\0", targetTree),
    );
    const modeCommit = await writeObject(
      origin.path,
      "commit",
      `tree ${paddedTree}\nauthor Manamurl Test <test@example.invalid> 1700000000 +0000\ncommitter Manamurl Test <test@example.invalid> 1700000000 +0000\n\npadded mode\n`,
    );
    await setBranch(origin.path, "tz", timeZoneCommit);
    await setBranch(origin.path, "space", spaceCommit);
    await setBranch(origin.path, "mode", modeCommit);

    const mirror = join(base, "mirror");
    const result = await makeMirror(systemClock, mirror, origin.path);
    expect(result).toEqual({ kind: "success", value: true });

    const branches = await listBranches(systemClock, mirror);
    expect(branches.kind).toBe("success");
    if (branches.kind === "success") {
      const byName = new Map(branches.value.map((entry) => [entry.name, entry.commit]));
      expect(byName.get("tz")).toBe(timeZoneCommit);
      expect(byName.get("space")).toBe(spaceCommit);
      expect(byName.get("mode")).toBe(modeCommit);
    }
    for (const commit of [timeZoneCommit, spaceCommit, modeCommit]) {
      const type = await git(mirror, ["cat-file", "-t", commit]);
      expect(type.stdout.trim()).toBe("commit");
    }
  } finally {
    if (originPath !== undefined) {
      await rm(originPath, { recursive: true, force: true });
    }
    await rm(base, { recursive: true, force: true });
  }
});

test("GIT-7: a cut connection leaves no mirror", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-mirror-test-"));
  let server: GitServer | undefined;
  try {
    const origin = await makeOrigin({ "a.txt": "a\n" });
    const root = join(base, "serving");
    await mkdir(root);
    await rename(origin.path, join(root, "origin"));
    server = await startGitServer(root);
    server.setMode("cut");
    const parent = join(base, "mirrors");
    await mkdir(parent);
    const mirror = join(parent, "mirror");
    const result = await makeMirror(systemClock, mirror, server.url("origin"));
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("connection_lost");
    }
    expect(await readdir(parent)).toEqual([]);
  } finally {
    await stopServer(server);
    await rm(base, { recursive: true, force: true });
  }
});
