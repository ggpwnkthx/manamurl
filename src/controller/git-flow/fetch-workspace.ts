import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import type { Controller } from "../components/start-controller";
import { controllerFiles } from "../data-model/controller-files";
import { workspaceNames } from "../data-model/object-names";
import { takeCommits } from "./workspace-refs";

export async function fetchWorkspaceHead(
  controller: Controller,
  workspaceId: string,
): Promise<Outcome<{ commit: string }, "no_branch" | "bad_object" | "git_failed">> {
  return await controller.lifecycle.locks.run(workspaceId, "fetch_head", async () => {
    const stored = controller.store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      return failure("git_failed", `There is no workspace ${workspaceId}.`);
    }
    const record = stored.item;

    const hostResult = controller.lifecycle.hostOf(record.hostId);
    switch (hostResult.kind) {
      case "failure":
        return unknown("connection_lost", hostResult.message, hostResult.externalText);
      case "unknown":
        return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
      case "success":
        break;
      default:
        return assertNever(hostResult);
    }

    const names = workspaceNames(workspaceId);
    const mirror = controllerFiles(controller.directories).mirror(record.projectId);
    const fetched = await takeCommits(
      controller.clock,
      mirror,
      workspaceId,
      { kind: "engine", engine: hostResult.value.access, container: names.main },
      record.branch,
    );
    switch (fetched.kind) {
      case "success":
        return success({ commit: fetched.value.commit });
      case "unknown":
        return unknown(fetched.cause, fetched.message, fetched.externalText);
      case "failure": {
        const text = `${fetched.message}\n${fetched.externalText ?? ""}`;
        if (fetched.reason === "git_refused" && text.includes("couldn't find remote ref")) {
          return failure("no_branch", "The workspace branch is absent.", fetched.externalText);
        }
        if (fetched.reason === "git_refused" && text.includes("fsck")) {
          return failure(
            "bad_object",
            "The workspace branch has a bad object.",
            fetched.externalText,
          );
        }
        return failure("git_failed", fetched.message, fetched.externalText);
      }
      default:
        return assertNever(fetched);
    }
  });
}
