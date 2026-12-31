import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { workspaceOutputs } from "../../src/controller/diagnostics/container-outputs";
import { changeEngine } from "../../src/controller/engine-results/engine";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { requestChange, requestRead } from "../../src/controller/transport/workspace-link";
import { newOperationId } from "../../src/shared/records/identifiers";
import { type E2eLifecycle, openE2eLifecycle } from "../../src/testing/e2e-lifecycle";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";

function supervisorText(value: unknown): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "text" in value &&
    typeof value.text === "string"
  ) {
    return value.text;
  }
  throw new Error("the supervisor log answer has no text");
}

forEachTarget("workspace-output", (target) => {
  let lifecycle: E2eLifecycle | undefined;
  let repositoryPath: string | undefined;
  let workspaceId: string | undefined;
  let logText = "";

  beforeAll(async () => {
    const made = await makeGitRepository({ "README.md": "Workspace output test\n" });
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    repositoryPath = made.value.path;
    lifecycle = await openE2eLifecycle(target);
    const current = lifecycle;
    const projectId = await current.addProject(repositoryPath);
    const created = await createWorkspace(current.deps, {
      projectId,
      hostId: LOCAL_HOST_ID,
      name: "output",
      taskPrompt: "zq91-prompt",
      values: { networkMode: "public" },
    });
    if (created.kind !== "success") {
      throw new Error(
        created.kind === "failure" ? created.message : `${created.cause}: ${created.message}`,
      );
    }
    workspaceId = created.value.workspaceId;
    const names = workspaceNames(workspaceId);
    const found = current.deps.links.get(workspaceId);
    if (!found.found) {
      throw new Error(`the workspace ${workspaceId} has no link`);
    }
    const link = found.item;
    const opened = await requestChange(
      link,
      "term.open",
      {
        terminal: "zq",
        argv: ["echo", "zq92-output"],
        cwd: "/workspace",
        cols: 80,
        rows: 24,
        env: { ZQ_SECRET: "zq93-secret" },
      },
      newOperationId(current.deps.ids, current.deps.clock),
    );
    expect(opened.kind).toBe("success");
    if (opened.kind !== "success") {
      throw new Error(opened.message);
    }
    const wrote = await changeEngine(target.engine, {
      args: ["exec", names.main, "sh", "-c", "printf zq94 > /workspace/zq94-file"],
    });
    expect(wrote.kind).toBe("success");
    if (wrote.kind !== "success") {
      throw new Error(wrote.message);
    }
    if (!wrote.value.found) {
      throw new Error("the engine gave no answer for the exec");
    }
    expect(wrote.value.item.exitCode).toBe(0);

    const failed = await requestRead(link, "term.read", { terminal: "absent" }, 1);
    expect(failed.kind).toBe("failure");

    const log = await requestRead(link, "supervisor.log", {}, 1);
    expect(log.kind).toBe("success");
    if (log.kind !== "success") {
      throw new Error(log.message);
    }
    logText = supervisorText(log.value);
  });

  afterAll(async () => {
    const current = lifecycle;
    lifecycle = undefined;
    try {
      if (current !== undefined) {
        await current.close();
      }
    } finally {
      try {
        await target.cleanup();
      } finally {
        if (repositoryPath !== undefined) {
          await rm(repositoryPath, { recursive: true, force: true });
        }
      }
    }
  });

  test("DGN-15: each container of a real workspace gives its output", async () => {
    const current = lifecycle;
    const id = workspaceId;
    if (current === undefined || id === undefined) {
      throw new Error("the workspace is not ready");
    }
    const names = workspaceNames(id);
    const result = await workspaceOutputs(current.deps, id);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    expect(result.value.map((entry) => entry.container).sort()).toEqual(
      [names.main, names.gate].sort(),
    );
    for (const entry of result.value) {
      expect(entry.output.known).toBe(true);
    }
  });

  test("DGN-50: the log of a real supervisor has no work of the person", () => {
    expect(logText).not.toBe("");
    expect(logText).toContain("term.read");
    for (const word of ["zq91", "zq92", "zq93", "zq94"]) {
      expect(logText).not.toContain(word);
    }
  });
});
