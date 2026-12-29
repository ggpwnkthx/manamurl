import { rm } from "node:fs/promises";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { controllerFiles } from "../data-model/controller-files";
import { makeMirror } from "../git-flow/mirror";
import type { Refresher } from "../git-flow/refresh";
import { type GitRefusal, runGit } from "../git-flow/run-git";
import type { ManamurlDirectories } from "../installation/directories";
import type { Store } from "../store/store";
import type { ProjectRecords, StoredProject } from "./project-records";
import { checkDirectory, parseSource } from "./source-address";

export type ChangeSourceDeps = {
  records: ProjectRecords;
  store: Store;
  directories: ManamurlDirectories;
  clock: Clock;
  refresher: Refresher;
};

export type ChangeSourceRefusal =
  | GitRefusal
  | "source_not_valid"
  | "source_has_login"
  | "no_directory"
  | "no_repository"
  | "not_found"
  | "record_not_readable"
  | "base_commit_absent"
  | "not_saved";

export async function changeSource(
  deps: ChangeSourceDeps,
  projectId: string,
  sourceText: string,
  signal?: AbortSignal,
): Promise<Outcome<StoredProject, ChangeSourceRefusal>> {
  const parsed = parseSource(sourceText);
  if (parsed.kind !== "success") {
    return parsed;
  }
  const source = parsed.value;
  if (source.kind === "directory") {
    const checked = await checkDirectory(deps.clock, source.path);
    if (checked.kind !== "success") {
      return checked;
    }
  }

  const bases = deps.store
    .list(workspaceKind)
    .map((stored) => stored.value)
    .filter((workspace) => workspace.projectId === projectId)
    .map((workspace) => ({ name: workspace.name, commit: workspace.baseCommit }));
  const bad = deps.store.badRecords().find((record) => record.kind === workspaceKind.name);
  if (bad !== undefined) {
    return failure(
      "record_not_readable",
      `The record of the workspace ${bad.key} is not readable.`,
    );
  }

  const address = source.kind === "directory" ? source.path : source.address;
  const files = controllerFiles(deps.directories);
  const checkMirror = `${files.mirror(projectId)}.check`;
  try {
    const mirrored = await makeMirror(deps.clock, checkMirror, address, signal);
    if (mirrored.kind !== "success") {
      return mirrored;
    }

    const absent: { name: string; commit: string }[] = [];
    for (const base of bases) {
      const checked = await runGit(deps.clock, {
        directory: checkMirror,
        args: ["cat-file", "-e", `${base.commit}^{commit}`],
      });
      switch (checked.kind) {
        case "success":
          break;
        case "failure":
          absent.push(base);
          break;
        case "unknown":
          if (checked.cause === "error_text_not_known") {
            absent.push(base);
            break;
          }
          return checked;
        default:
          return assertNever(checked);
      }
    }
    if (absent.length > 0) {
      return failure(
        "base_commit_absent",
        `The new repository does not have the base commit of: ${absent
          .map((base) => `${base.name} (${base.commit})`)
          .join(", ")}`,
      );
    }

    const saved = await deps.records.update(projectId, (old) =>
      success({ ...old, source: sourceText }),
    );
    switch (saved.kind) {
      case "success":
        await deps.refresher.refresh(projectId);
        return success(saved.value);
      case "failure":
        if (saved.reason === "not_found") {
          return failure(saved.reason, saved.message, saved.externalText);
        }
        return failure("not_saved", saved.message);
      case "unknown":
        return unknown(saved.cause, saved.message, saved.externalText);
      default:
        return assertNever(saved);
    }
  } finally {
    await rm(checkMirror, { recursive: true, force: true });
  }
}
