import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Outcome } from "../../shared/outcome";
import { makeGitRepository } from "../../testing/git-repository";
import { runProgram } from "../../testing/run-program";
import { buildTrees } from "./build-trees";
import { takeCheckpoint } from "./checkpoint";
import { runSafeGit } from "./safe-git";

async function runGit(repository: string, args: string[]): Promise<string> {
  const result = await runProgram(["git", "-C", repository, ...args]);
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  if (result.value.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.value.stderr}`);
  }
  return result.value.stdout;
}

function resultValue<T>(result: Outcome<T, "git_failed">): T {
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

async function makeRepository(files: Record<string, string>): Promise<string> {
  const made = await makeGitRepository(files);
  return resultValue(made).path;
}

async function readTreeFiles(directory: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  async function visit(current: string, prefix: string): Promise<void> {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === ".git") {
        continue;
      }
      const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        await visit(full, relative);
      } else {
        files[relative] = await readFile(full, "utf8");
      }
    }
  }
  await visit(directory, "");
  return files;
}

function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

test("SNP-31: the two trees have the present files and the staged files", async () => {
  const repository = await makeRepository({
    "a.txt": "a-old\n",
    "rename.txt": "rename-me\n",
    "delete.txt": "delete-me\n",
    "staged.txt": "staged-v0\n",
  });
  try {
    await writeFile(join(repository, "a.txt"), "a-new\n");
    await runGit(repository, ["mv", "rename.txt", "renamed.txt"]);
    await rm(join(repository, "delete.txt"));
    await mkdir(join(repository, "new", "dir"), { recursive: true });
    await writeFile(join(repository, "new", "dir", "new.txt"), "new-file\n");
    await writeFile(join(repository, "staged.txt"), "staged-v1\n");
    await runGit(repository, ["add", "staged.txt"]);
    await writeFile(join(repository, "staged.txt"), "staged-v2\n");

    const trees = resultValue(await buildTrees(repository));

    expect(await runGit(repository, ["show", `${trees.indexTree}:staged.txt`])).toBe("staged-v1\n");
    expect(await runGit(repository, ["show", `${trees.workTree}:staged.txt`])).toBe("staged-v2\n");

    const disk = await readTreeFiles(repository);
    const listed = (await runGit(repository, ["ls-tree", "-r", "--name-only", trees.workTree]))
      .split("\n")
      .filter((name) => name !== "")
      .sort();
    expect(listed).toEqual(Object.keys(disk).sort());
    for (const [name, contents] of Object.entries(disk)) {
      expect(await runGit(repository, ["show", `${trees.workTree}:${name}`])).toBe(contents);
    }
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test("SNP-31: the trees change nothing for the agent", async () => {
  const repository = await makeRepository({
    "tracked.txt": "tracked-v0\n",
    "staged.txt": "staged-v0\n",
  });
  try {
    await writeFile(join(repository, "tracked.txt"), "tracked-v1\n");
    await writeFile(join(repository, "staged.txt"), "staged-v1\n");
    await runGit(repository, ["add", "staged.txt"]);
    await writeFile(join(repository, "staged.txt"), "staged-v2\n");
    await writeFile(join(repository, "untracked.txt"), "untracked\n");

    const beforeIndex = sha256(await readFile(join(repository, ".git", "index")));
    const beforeHead = (await runGit(repository, ["rev-parse", "HEAD"])).trim();
    const beforeRefs = await runGit(repository, ["for-each-ref"]);
    const beforeFiles = await readTreeFiles(repository);

    resultValue(await buildTrees(repository));

    const afterIndex = sha256(await readFile(join(repository, ".git", "index")));
    const afterHead = (await runGit(repository, ["rev-parse", "HEAD"])).trim();
    const afterRefs = await runGit(repository, ["for-each-ref"]);
    const afterFiles = await readTreeFiles(repository);
    expect(afterIndex).toBe(beforeIndex);
    expect(afterHead).toBe(beforeHead);
    expect(afterRefs).toBe(beforeRefs);
    expect(afterFiles).toEqual(beforeFiles);
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test("SNP-31: a file that changed at the time of the index is saved", async () => {
  const repository = await makeRepository({ "f.txt": "aaaa" });
  try {
    const moment = new Date("2020-01-01T00:00:00.000Z");
    const file = join(repository, "f.txt");
    const index = join(repository, ".git", "index");
    await utimes(file, moment, moment);
    await runGit(repository, ["add", "f.txt"]);
    await utimes(index, moment, moment);
    await writeFile(file, "bbbb");
    await utimes(file, moment, moment);

    const trees = resultValue(await buildTrees(repository));

    expect(await runGit(repository, ["show", `${trees.workTree}:f.txt`])).toBe("bbbb");
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test("SNP-31: no program of the repository starts", async () => {
  const repository = await makeRepository({
    ".gitattributes": "filtered.txt filter=evil\n",
    "filtered.txt": "old\n",
  });
  const scripts = await mkdtemp(join(tmpdir(), "manamurl-snp31-programs-"));
  try {
    const hookMarker = join(scripts, "hook-marker");
    const monitorMarker = join(scripts, "monitor-marker");
    const filterMarker = join(scripts, "filter-marker");

    const hook = join(repository, ".git", "hooks", "post-index-change");
    await writeFile(hook, `#!/bin/sh\necho hook > '${hookMarker}'\n`);
    await chmod(hook, 0o755);

    const monitor = join(scripts, "fsmonitor.sh");
    await writeFile(monitor, `#!/bin/sh\necho monitor > '${monitorMarker}'\nexit 0\n`);
    await chmod(monitor, 0o755);

    const filter = join(scripts, "filter.sh");
    await writeFile(filter, `#!/bin/sh\necho filter > '${filterMarker}'\nprintf 'FILTERED\\n'\n`);
    await chmod(filter, 0o755);

    await runGit(repository, ["config", "core.fsmonitor", monitor]);
    await runGit(repository, ["config", "filter.evil.clean", filter]);
    await writeFile(join(repository, "filtered.txt"), "disk bytes\n");

    const trees = resultValue(await buildTrees(repository));

    expect(await pathExists(hookMarker)).toBe(false);
    expect(await pathExists(monitorMarker)).toBe(false);
    expect(await pathExists(filterMarker)).toBe(false);
    expect(await runGit(repository, ["show", `${trees.workTree}:filtered.txt`])).toBe(
      "disk bytes\n",
    );
  } finally {
    await rm(scripts, { recursive: true, force: true });
    await rm(repository, { recursive: true, force: true });
  }
});

test("SNP-31: the commit has the two trees", async () => {
  const repository = await makeRepository({ "f.txt": "v0\n" });
  try {
    await writeFile(join(repository, "f.txt"), "staged\n");
    await runGit(repository, ["add", "f.txt"]);
    await writeFile(join(repository, "f.txt"), "working\n");

    const trees = resultValue(await buildTrees(repository));
    const checkpoint = resultValue(await takeCheckpoint(repository));
    const head = (await runGit(repository, ["rev-parse", "HEAD"])).trim();

    expect((await runGit(repository, ["rev-parse", `${checkpoint.commit}^1`])).trim()).toBe(head);
    const parents = (
      await runGit(repository, ["rev-list", "--parents", "-n", "1", checkpoint.commit])
    )
      .trim()
      .split(" ");
    expect(parents.length).toBe(3);
    expect((await runGit(repository, ["rev-parse", `${checkpoint.commit}^2^{tree}`])).trim()).toBe(
      trees.indexTree,
    );
    expect((await runGit(repository, ["rev-parse", `${checkpoint.commit}^{tree}`])).trim()).toBe(
      trees.workTree,
    );
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test("SNP-31: a git command that fails gives a failure", async () => {
  const repository = await makeRepository({ "f.txt": "v0\n" });
  const fakeDirectory = await mkdtemp(join(tmpdir(), "manamurl-snp31-git-"));
  try {
    const realGit = Bun.which("git");
    if (realGit === null) {
      throw new Error("git is not in PATH");
    }
    const fakeGit = join(fakeDirectory, "git");
    await writeFile(
      fakeGit,
      `#!/bin/sh\nfor arg in "$@"; do\n  if [ "$arg" = "$FAIL_SUBCOMMAND" ]; then\n    echo "fake git failure" >&2\n    exit 1\n  fi\ndone\nexec '${realGit}' "$@"\n`,
    );
    await chmod(fakeGit, 0o755);
    const path = `${fakeDirectory}:${process.env.PATH ?? ""}`;

    for (const command of ["write-tree", "add", "ls-files"]) {
      const result = await buildTrees(repository, {
        env: { PATH: path, FAIL_SUBCOMMAND: command },
      });
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("git_failed");
      }
    }

    const failed = await runSafeGit(["show-ref", "--verify", "--quiet", "refs/heads/none"], {
      cwd: repository,
    });
    expect(failed.kind).toBe("failure");
    if (failed.kind === "failure") {
      expect(failed.reason).toBe("git_failed");
    }

    const allowed = await runSafeGit(["show-ref", "--verify", "--quiet", "refs/heads/none"], {
      cwd: repository,
      exitCodes: [0, 1],
    });
    expect(allowed.kind).toBe("success");
    if (allowed.kind === "success") {
      expect(allowed.value.exitCode).toBe(1);
    }
  } finally {
    await rm(fakeDirectory, { recursive: true, force: true });
    await rm(repository, { recursive: true, force: true });
  }
});
