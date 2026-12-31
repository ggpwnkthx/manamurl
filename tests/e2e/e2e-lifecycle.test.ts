import { expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { readEngine } from "../../src/controller/engine-results/engine";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { type E2eLifecycle, openE2eLifecycle } from "../../src/testing/e2e-lifecycle";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";

forEachTarget("e2e lifecycle", (target) => {
  test("the lifecycle of a test starts a workspace and keeps its commands", async () => {
    const made = await makeGitRepository({ "README.md": "E2E lifecycle test\n" });
    expect(made.kind).toBe("success");
    if (made.kind !== "success") {
      throw new Error(made.message);
    }
    const repositoryPath = made.value.path;
    let lifecycle: E2eLifecycle | undefined;
    try {
      lifecycle = await openE2eLifecycle(target);
      const current = lifecycle;
      const projectId = await current.addProject(repositoryPath);
      const created = await createWorkspace(current.deps, {
        projectId,
        hostId: LOCAL_HOST_ID,
        name: "lifecycle",
        taskPrompt: "Start a workspace for the lifecycle test",
      });
      expect(created.kind).toBe("success");
      if (created.kind !== "success") {
        throw new Error(created.message);
      }
      const id = created.value.workspaceId;
      const names = workspaceNames(id);
      const creates = current.commands.filter(
        (command) =>
          command[0] === "create" && command[command.indexOf("--name") + 1] === names.main,
      );
      expect(creates).toHaveLength(1);

      await current.close();
      lifecycle = undefined;
      await target.cleanup();

      const listed = await readEngine(target.engine, {
        args: [
          "ps",
          "--all",
          "--filter",
          `label=manamurl.workspace=${id}`,
          "--format",
          "{{.Names}}",
        ],
      });
      expect(listed.kind).toBe("success");
      if (listed.kind !== "success") {
        throw new Error(listed.message);
      }
      if (!listed.value.found) {
        throw new Error("the engine did not answer the list of containers");
      }
      expect(new TextDecoder().decode(listed.value.item.stdout).trim()).toBe("");
    } finally {
      if (lifecycle !== undefined) {
        await lifecycle.close();
      }
      await rm(repositoryPath, { recursive: true, force: true });
    }
  });
});
