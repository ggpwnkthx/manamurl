import { mkdtemp, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { failure, type Outcome, success } from "../../shared/outcome";
import { type GitOutput, runSafeGit, type SafeGitOptions } from "./safe-git";

export type Trees = {
  indexTree: string;
  workTree: string;
  head: string | null;
  branch: string | null;
  conflict?: string;
};

type BuildOptions = SafeGitOptions & { leaveOut?: string[] };

type ExtraOptions = {
  stdin?: Uint8Array;
  exitCodes?: readonly number[];
};

const DEFAULT_LFS_PROGRAM = "/usr/bin/git-lfs";
const textDecoder = new TextDecoder();

function decode(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

async function indexExists(path: string): Promise<Outcome<boolean, "git_failed">> {
  try {
    await stat(path);
    return success(true);
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return success(false);
    }
    return failure("git_failed", `The index could not be read: ${errorText(error)}`);
  }
}

async function copyIndex(
  source: string,
  destination: string,
): Promise<Outcome<true, "git_failed">> {
  try {
    const child = Bun.spawn(["cp", "--preserve=timestamps", source, destination], {
      stdin: "ignore",
      stdout: "ignore",
      stderr: "pipe",
    });
    const [exitCode, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
    if (exitCode !== 0) {
      return failure("git_failed", `cp failed: ${stderr.trim()}`);
    }
    return success(true);
  } catch (error) {
    return failure("git_failed", `cp failed: ${errorText(error)}`);
  }
}

function filterEnvironment(names: Set<string>, lfsProgram: string): Record<string, string> {
  const pairs: Array<[string, string]> = [];
  for (const name of names) {
    if (name === "lfs") {
      pairs.push([`filter.${name}.clean`, `${lfsProgram} clean -- %f`]);
      pairs.push([`filter.${name}.smudge`, ""]);
      pairs.push([`filter.${name}.process`, ""]);
      pairs.push([`filter.${name}.required`, "true"]);
    } else {
      pairs.push([`filter.${name}.clean`, ""]);
      pairs.push([`filter.${name}.smudge`, ""]);
      pairs.push([`filter.${name}.process`, ""]);
      pairs.push([`filter.${name}.required`, "false"]);
    }
  }
  const environment: Record<string, string> = {
    GIT_CONFIG_COUNT: String(pairs.length),
  };
  pairs.forEach(([key, value], index) => {
    environment[`GIT_CONFIG_KEY_${index}`] = key;
    environment[`GIT_CONFIG_VALUE_${index}`] = value;
  });
  return environment;
}

function filterNames(output: Uint8Array): Set<string> {
  const names = new Set<string>();
  for (const line of decode(output).split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "") {
      continue;
    }
    const key = trimmed.split(/\s+/, 1)[0];
    if (key === undefined || !key.startsWith("filter.")) {
      continue;
    }
    const rest = key.slice("filter.".length);
    const dot = rest.lastIndexOf(".");
    if (dot > 0) {
      names.add(rest.slice(0, dot));
    }
  }
  return names;
}

function runIn(
  repository: string,
  environment: Record<string, string>,
  options: BuildOptions | undefined,
  args: string[],
  extra?: ExtraOptions,
): Promise<Outcome<GitOutput, "git_failed">> {
  return runSafeGit(args, {
    cwd: repository,
    env: environment,
    ...(options?.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    ...(options?.lfsProgram === undefined ? {} : { lfsProgram: options.lfsProgram }),
    ...(extra?.stdin === undefined ? {} : { stdin: extra.stdin }),
    ...(extra?.exitCodes === undefined ? {} : { exitCodes: extra.exitCodes }),
  });
}

async function buildWithTemporaryIndex(
  repository: string,
  gitDirectory: string,
  temporaryDirectory: string,
  environment: Record<string, string>,
  options: BuildOptions | undefined,
): Promise<Outcome<Trees, "git_failed">> {
  const temporaryIndex = join(temporaryDirectory, "index");
  const sourceIndex = join(gitDirectory, "index");
  const existsResult = await indexExists(sourceIndex);
  if (existsResult.kind !== "success") {
    return existsResult;
  }
  if (existsResult.value) {
    const copied = await copyIndex(sourceIndex, temporaryIndex);
    if (copied.kind !== "success") {
      return copied;
    }
  }
  const indexEnvironment = { ...environment, GIT_INDEX_FILE: temporaryIndex };
  const run = (args: string[], extra?: ExtraOptions): Promise<Outcome<GitOutput, "git_failed">> =>
    runIn(repository, indexEnvironment, options, args, extra);

  const unmergedResult = await run(["ls-files", "--unmerged", "-z"]);
  if (unmergedResult.kind !== "success") {
    return unmergedResult;
  }
  const hasConflict = unmergedResult.value.stdout.length > 0;
  let conflict: string | undefined;
  if (hasConflict) {
    const stageResult = await run(["ls-files", "--stage", "--unmerged"]);
    if (stageResult.kind !== "success") {
      return stageResult;
    }
    conflict = decode(stageResult.value.stdout);
  }

  let indexTree: string | null = null;
  if (!hasConflict) {
    const indexTreeResult = await run(["write-tree"]);
    if (indexTreeResult.kind !== "success") {
      return indexTreeResult;
    }
    indexTree = decode(indexTreeResult.value.stdout).trim();
  }

  const pathspecs = [".", ...(options?.leaveOut ?? []).map((path) => `:(exclude,literal)${path}`)];
  const encoder = new TextEncoder();
  const stdin = encoder.encode(pathspecs.map((path) => `${path}\0`).join(""));
  const addResult = await run(
    ["add", "--all", "--ignore-errors", "--pathspec-from-file=-", "--pathspec-file-nul"],
    { stdin },
  );
  if (addResult.kind !== "success") {
    return addResult;
  }

  const workTreeResult = await run(["write-tree"]);
  if (workTreeResult.kind !== "success") {
    return workTreeResult;
  }
  const workTree = decode(workTreeResult.value.stdout).trim();

  const headResult = await runIn(
    repository,
    environment,
    options,
    ["rev-parse", "--verify", "--quiet", "HEAD"],
    { exitCodes: [0, 1] },
  );
  if (headResult.kind !== "success") {
    return headResult;
  }
  const head =
    headResult.value.exitCode === 0 ? decode(headResult.value.stdout).trim() || null : null;

  const branchResult = await runIn(
    repository,
    environment,
    options,
    ["symbolic-ref", "--quiet", "--short", "HEAD"],
    { exitCodes: [0, 1] },
  );
  if (branchResult.kind !== "success") {
    return branchResult;
  }
  const branch =
    branchResult.value.exitCode === 0 ? decode(branchResult.value.stdout).trim() || null : null;

  return success({
    indexTree: indexTree ?? workTree,
    workTree,
    head,
    branch,
    ...(conflict === undefined ? {} : { conflict }),
  });
}

export async function buildTrees(
  repository: string,
  options?: BuildOptions,
): Promise<Outcome<Trees, "git_failed">> {
  const configResult = await runIn(
    repository,
    options?.env ?? {},
    options,
    ["config", "--get-regexp", "^filter\\."],
    { exitCodes: [0, 1] },
  );
  if (configResult.kind !== "success") {
    return configResult;
  }
  const names =
    configResult.value.exitCode === 0 ? filterNames(configResult.value.stdout) : new Set<string>();
  const lfsProgram = options?.lfsProgram ?? DEFAULT_LFS_PROGRAM;
  const environment = {
    ...(options?.env ?? {}),
    ...filterEnvironment(names, lfsProgram),
  };

  const gitDirResult = await runIn(repository, environment, options, [
    "rev-parse",
    "--absolute-git-dir",
  ]);
  if (gitDirResult.kind !== "success") {
    return gitDirResult;
  }
  const gitDirectory = decode(gitDirResult.value.stdout).trim();

  let temporaryDirectory: string | null = null;
  let result: Outcome<Trees, "git_failed">;
  try {
    temporaryDirectory = await mkdtemp(join(gitDirectory, "manamurl-index-"));
    result = await buildWithTemporaryIndex(
      repository,
      gitDirectory,
      temporaryDirectory,
      environment,
      options,
    );
  } catch (error) {
    result = failure("git_failed", `The temporary index failed: ${errorText(error)}`);
  }
  if (temporaryDirectory !== null) {
    try {
      await rm(temporaryDirectory, { recursive: true, force: true });
    } catch (error) {
      return failure("git_failed", `The temporary index could not be removed: ${errorText(error)}`);
    }
  }
  return result;
}
