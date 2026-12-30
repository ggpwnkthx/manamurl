import { afterAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeExecEngine } from "../../testing/exec-engine";
import { makeGitRepository } from "../../testing/git-repository";
import { runProgram } from "../../testing/run-program";
import { enginePush, REPOSITORY_REFERENCES } from "./engine-push";

const cleanupPaths: string[] = [];
const cleanupEngines: Array<() => Promise<void>> = [];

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

afterAll(async () => {
  for (const remove of cleanupEngines) {
    await remove();
  }
  for (const path of cleanupPaths) {
    await rm(path, { recursive: true, force: true });
  }
});

let mirror = "";
let target = "";
let secondCommit = "";
let engine: Awaited<ReturnType<typeof makeExecEngine>> | undefined;

test("GIT-17: only the branches and tags of the origin go to the volume", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-engine-push-"));
  cleanupPaths.push(root);
  const originResult = await makeGitRepository({ "file.txt": "hello\n" });
  if (originResult.kind !== "success") {
    throw new Error(originResult.message);
  }
  const origin = originResult.value;
  cleanupPaths.push(origin.path);

  await git(origin.path, ["branch", "old"]);
  await git(origin.path, ["tag", "v1"]);
  const tree = (await git(origin.path, ["rev-parse", "HEAD^{tree}"])).trim();
  secondCommit = (await git(origin.path, ["commit-tree", tree, "-m", "not of the origin"])).trim();
  await git(origin.path, ["update-ref", "refs/manamurl/x1x1x1/head", secondCommit]);

  mirror = join(root, "mirror");
  await git(root, ["clone", "--bare", "--quiet", origin.path, mirror]);
  await git(mirror, [
    "fetch",
    "--quiet",
    origin.path,
    "+refs/manamurl/x1x1x1/head:refs/manamurl/x1x1x1/head",
  ]);

  target = join(root, "target");
  await git(root, ["init", "--bare", "--quiet", target]);

  const made = await makeExecEngine({ c1: { "/manamurl/repo": target } });
  engine = made;
  cleanupEngines.push(made.remove);

  const result = await enginePush(made.engine, {
    mirror,
    container: "c1",
    directory: "/manamurl/repo",
    references: REPOSITORY_REFERENCES,
    prune: true,
  });
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value).toBe(true);
  }

  const exists = await runProgram(["git", "-C", target, "cat-file", "-e", secondCommit]);
  expect(exists.kind).toBe("success");
  if (exists.kind === "success") {
    expect(exists.value.exitCode).not.toBe(0);
  }

  const mirrorRefs = await git(mirror, ["for-each-ref", "refs/heads", "refs/tags"]);
  const targetRefs = await git(target, ["for-each-ref", "refs/heads", "refs/tags"]);
  expect(targetRefs).toBe(mirrorRefs);
});

test("GIT-17: a branch that the origin deleted goes away in the volume", async () => {
  await git(mirror, ["update-ref", "-d", "refs/heads/old"]);
  if (engine === undefined) {
    throw new Error("the first test did not make the engine");
  }
  const result = await enginePush(engine.engine, {
    mirror,
    container: "c1",
    directory: "/manamurl/repo",
    references: REPOSITORY_REFERENCES,
    prune: true,
  });
  expect(result.kind).toBe("success");
  const names = (await git(target, ["for-each-ref", "--format=%(refname)", "refs/heads"]))
    .split("\n")
    .filter((name) => name !== "");
  expect(names).not.toContain("refs/heads/old");
});

test("GIT-17: a lost answer is examined", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-engine-push-lost-"));
  cleanupPaths.push(root);
  const emptyTarget = join(root, "target");
  await git(root, ["init", "--bare", "--quiet", emptyTarget]);
  const made = await makeExecEngine({ c1: { "/manamurl/repo": emptyTarget } });
  cleanupEngines.push(made.remove);

  made.loseNext("after");
  const first = await enginePush(made.engine, {
    mirror,
    container: "c1",
    directory: "/manamurl/repo",
    references: REPOSITORY_REFERENCES,
    prune: true,
  });
  expect(first.kind).toBe("success");
  if (first.kind === "success") {
    expect(first.value).toBe(true);
  }
  const calls = made.calls();
  expect(calls.length).toBe(2);

  const tree = (await git(mirror, ["rev-parse", "HEAD^{tree}"])).trim();
  const newCommit = (
    await git(mirror, [
      "-c",
      "user.name=Manamurl Test",
      "-c",
      "user.email=test@example.invalid",
      "commit-tree",
      tree,
      "-m",
      "a new commit",
    ])
  ).trim();
  await git(mirror, ["update-ref", "refs/heads/main", newCommit]);

  made.loseNext("before");
  const second = await enginePush(made.engine, {
    mirror,
    container: "c1",
    directory: "/manamurl/repo",
    references: REPOSITORY_REFERENCES,
    prune: true,
  });
  expect(second.kind).toBe("unknown");
});
test("GIT-17: a lost push of one commit is not taken for done", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-engine-push-one-"));
  cleanupPaths.push(root);
  const originResult = await makeGitRepository({ "one.txt": "one\n" });
  if (originResult.kind !== "success") {
    throw new Error(originResult.message);
  }
  const origin = originResult.value;
  cleanupPaths.push(origin.path);

  const afterTarget = join(root, "after");
  await git(root, ["init", "--bare", "--quiet", afterTarget]);
  const madeAfter = await makeExecEngine({ c1: { "/workspace": afterTarget } });
  cleanupEngines.push(madeAfter.remove);
  madeAfter.loseNext("after");
  const after = await enginePush(madeAfter.engine, {
    mirror: origin.path,
    container: "c1",
    directory: "/workspace",
    references: [`+${origin.head}:refs/remotes/manamurl/x`],
    prune: false,
  });
  expect(after.kind).toBe("success");

  const beforeTarget = join(root, "before");
  await git(root, ["init", "--bare", "--quiet", beforeTarget]);
  const madeBefore = await makeExecEngine({ c1: { "/workspace": beforeTarget } });
  cleanupEngines.push(madeBefore.remove);
  madeBefore.loseNext("before");
  const before = await enginePush(madeBefore.engine, {
    mirror: origin.path,
    container: "c1",
    directory: "/workspace",
    references: [`+${origin.head}:refs/remotes/manamurl/x`],
    prune: false,
  });
  expect(before.kind).toBe("unknown");
  const exists = await runProgram(["git", "-C", beforeTarget, "cat-file", "-e", origin.head]);
  expect(exists.kind).toBe("success");
  if (exists.kind === "success") {
    expect(exists.value.exitCode).not.toBe(0);
  }
});
