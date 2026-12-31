import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import {
  ABSENT,
  CAUSE_TEXT,
  type Found,
  failure,
  found,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import type { EngineAccess } from "../engine-results/engine";
import { engineAddress } from "./engine-address";
import { type GitRefusal, runGit } from "./run-git";

const WORKSPACE_ID_PATTERN = /^[a-z0-9]{6,32}$/;
const ZERO_COMMIT = "0000000000000000000000000000000000000000";

export function workspaceRef(workspaceId: string, name: "base" | "head"): string {
  if (!WORKSPACE_ID_PATTERN.test(workspaceId)) {
    throw new Bug(`The workspace identifier ${workspaceId} is not valid.`);
  }
  return `refs/manamurl/${workspaceId}/${name}`;
}

export async function readRef(
  clock: Clock,
  mirror: string,
  ref: string,
): Promise<Outcome<Found<string>, GitRefusal>> {
  const result = await runGit(clock, {
    directory: mirror,
    args: ["for-each-ref", "--format=%(objectname)", ref],
  });
  switch (result.kind) {
    case "success": {
      const text = new TextDecoder().decode(result.value.stdout).trim();
      if (text === "") {
        return success(ABSENT);
      }
      return success(found(text));
    }
    case "failure":
      return result;
    case "unknown":
      return result;
    default:
      return assertNever(result);
  }
}

export async function keepBase(
  clock: Clock,
  mirror: string,
  workspaceId: string,
  commit: string,
): Promise<Outcome<true, GitRefusal | "base_is_different">> {
  const ref = workspaceRef(workspaceId, "base");
  const existing = await readRef(clock, mirror, ref);
  switch (existing.kind) {
    case "success": {
      if (existing.value.found) {
        if (existing.value.item === commit) {
          return success(true);
        }
        return failure(
          "base_is_different",
          "The workspace has a different base commit in the mirror.",
        );
      }
      break;
    }
    case "failure":
      return existing;
    case "unknown":
      return existing;
    default:
      return assertNever(existing);
  }
  const updated = await runGit(clock, {
    directory: mirror,
    args: ["update-ref", ref, commit, ZERO_COMMIT],
  });
  switch (updated.kind) {
    case "success":
      return success(true);
    case "failure":
      return updated;
    case "unknown":
      return updated;
    default:
      return assertNever(updated);
  }
}

export type CommitSource =
  { kind: "directory"; path: string } | { kind: "engine"; engine: EngineAccess; container: string };

export async function takeCommits(
  clock: Clock,
  mirror: string,
  workspaceId: string,
  source: CommitSource,
  branch: string,
): Promise<Outcome<{ commit: string }, GitRefusal>> {
  const headRef = workspaceRef(workspaceId, "head");
  let remote: string;
  let ext: { env: Readonly<Record<string, string>> } | undefined;
  switch (source.kind) {
    case "directory":
      remote = source.path;
      break;
    case "engine": {
      const address = engineAddress(source.engine, [
        "exec",
        "-i",
        source.container,
        "git",
        "upload-pack",
        "/workspace",
      ]);
      remote = address.address;
      ext = { env: address.env };
      break;
    }
    default:
      return assertNever(source);
  }
  const fetched = await runGit(clock, {
    directory: mirror,
    args: [
      "fetch",
      "--no-tags",
      "--no-write-fetch-head",
      "--no-recurse-submodules",
      "--",
      remote,
      `+refs/heads/${branch}:${headRef}`,
    ],
    transfer: true,
    ...(ext === undefined ? {} : { ext }),
  });
  switch (fetched.kind) {
    case "success":
      break;
    case "failure":
      return fetched;
    case "unknown":
      return fetched;
    default:
      return assertNever(fetched);
  }
  const head = await readRef(clock, mirror, headRef);
  switch (head.kind) {
    case "success": {
      if (head.value.found) {
        return success({ commit: head.value.item });
      }
      return unknown("bad_answer", CAUSE_TEXT.bad_answer);
    }
    case "failure":
      return head;
    case "unknown":
      return head;
    default:
      return assertNever(head);
  }
}
