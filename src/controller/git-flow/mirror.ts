import { rename, rm } from "node:fs/promises";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { ABSENT, type Found, found, type Outcome, success } from "../../shared/outcome";
import { type GitRefusal, runGit } from "./run-git";

export type Origin = {
  branches: string[];
  defaultBranch: Found<string>;
};

export async function readOrigin(
  clock: Clock,
  source: string,
  signal?: AbortSignal,
): Promise<Outcome<Origin, GitRefusal>> {
  const result = await runGit(clock, {
    args: ["ls-remote", "--symref", "--", source],
    ...(signal === undefined ? {} : { signal }),
  });
  switch (result.kind) {
    case "success": {
      const text = new TextDecoder().decode(result.value.stdout);
      const branches: string[] = [];
      let defaultBranch: Found<string> = ABSENT;
      for (const line of text.split("\n")) {
        const tab = line.indexOf("\t");
        if (tab < 0) {
          continue;
        }
        const left = line.slice(0, tab);
        const right = line.slice(tab + 1);
        if (left.startsWith("ref: refs/heads/") && right === "HEAD") {
          defaultBranch = found(left.slice("ref: refs/heads/".length));
        } else if (right.startsWith("refs/heads/")) {
          branches.push(right.slice("refs/heads/".length));
        }
      }
      return success({ branches, defaultBranch });
    }
    case "failure":
      return result;
    case "unknown":
      return result;
    default:
      return assertNever(result);
  }
}

export async function fetchOrigin(
  clock: Clock,
  mirror: string,
  source: string,
  signal?: AbortSignal,
): Promise<Outcome<true, GitRefusal>> {
  const result = await runGit(clock, {
    directory: mirror,
    args: [
      "fetch",
      "--prune",
      "--no-write-fetch-head",
      "--no-recurse-submodules",
      "--",
      source,
      "+refs/heads/*:refs/heads/*",
      "+refs/tags/*:refs/tags/*",
    ],
    transfer: true,
    ...(signal === undefined ? {} : { signal }),
  });
  switch (result.kind) {
    case "success":
      return success(true);
    case "failure":
      return result;
    case "unknown":
      return result;
    default:
      return assertNever(result);
  }
}

export async function makeMirror(
  clock: Clock,
  mirror: string,
  source: string,
  signal?: AbortSignal,
): Promise<Outcome<true, GitRefusal>> {
  const temporary = `${mirror}.new`;
  await rm(temporary, { recursive: true, force: true });
  const init = await runGit(clock, {
    args: ["init", "--bare", "--quiet", temporary],
    ...(signal === undefined ? {} : { signal }),
  });
  if (init.kind !== "success") {
    await rm(temporary, { recursive: true, force: true });
    return init;
  }
  const fetched = await fetchOrigin(clock, temporary, source, signal);
  if (fetched.kind !== "success") {
    await rm(temporary, { recursive: true, force: true });
    return fetched;
  }
  await rename(temporary, mirror);
  return success(true);
}

export async function listBranches(
  clock: Clock,
  mirror: string,
): Promise<Outcome<{ name: string; commit: string }[], GitRefusal>> {
  const result = await runGit(clock, {
    directory: mirror,
    args: ["for-each-ref", "--format=%(refname:lstrip=2)%09%(objectname)", "refs/heads/"],
  });
  switch (result.kind) {
    case "success": {
      const text = new TextDecoder().decode(result.value.stdout);
      const branches: { name: string; commit: string }[] = [];
      for (const line of text.split("\n")) {
        const tab = line.indexOf("\t");
        if (tab < 0) {
          continue;
        }
        branches.push({
          name: line.slice(0, tab),
          commit: line.slice(tab + 1),
        });
      }
      return success(branches);
    }
    case "failure":
      return result;
    case "unknown":
      return result;
    default:
      return assertNever(result);
  }
}
