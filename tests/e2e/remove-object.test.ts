import { afterEach, expect, test } from "bun:test";
import type { HostEngine } from "../../src/controller/containers/host-engine";
import {
  removeRepositoryVolume,
  removeWorkspaceVolume,
} from "../../src/controller/containers/remove-object";
import { ensureVolume } from "../../src/controller/containers/volumes";
import { removeWorkspaceContainers } from "../../src/controller/containers/workspace-objects";
import { workspaceLabels } from "../../src/controller/data-model/object-labels";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

forEachTarget("remove-object", (target) => {
  const workspaces: TestWorkspace[] = [];
  const directVolumes: { engine: HostEngine; name: string }[] = [];

  afterEach(async () => {
    const volumes = directVolumes.splice(0);
    for (const volume of volumes) {
      const removed = await volume.engine.change(["volume", "rm", volume.name]);
      if (removed.kind === "failure" && removed.reason === "absent") {
        continue;
      }
      if (removed.kind !== "success") {
        throw new Error(removed.message);
      }
    }
    const made = workspaces.splice(0);
    for (const workspace of made) {
      await workspace.cleanup();
    }
  });

  test("DAT-23: a volume with the project label of a different project stays", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const projectId = `${target.runId}aaaa`;
    const wrongProject = `${target.runId}bbbb`;

    const id = `${target.runId}fail`;
    const name = workspaceNames(id).codeVolume;
    const madeWrong = await ensureVolume(
      workspace.engine,
      name,
      workspaceLabels({ workspaceId: id, projectId: wrongProject }),
    );
    expect(madeWrong.kind).toBe("success");
    directVolumes.push({ engine: workspace.engine, name });

    const refused = await removeWorkspaceVolume(workspace.engine, name, {
      workspaceId: id,
      projectId,
    });
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("labels_differ");
    }
    const still = await workspace.engine.inspect("volume", name);
    expect(still.kind).toBe("success");
    if (still.kind === "success") {
      expect(still.value.found).toBe(true);
    }

    const okId = `${target.runId}good`;
    const okName = workspaceNames(okId).codeVolume;
    const madeOk = await ensureVolume(
      workspace.engine,
      okName,
      workspaceLabels({ workspaceId: okId, projectId }),
    );
    expect(madeOk.kind).toBe("success");
    directVolumes.push({ engine: workspace.engine, name: okName });

    const removed = await removeWorkspaceVolume(workspace.engine, okName, {
      workspaceId: okId,
      projectId,
    });
    expect(removed.kind).toBe("success");
    if (removed.kind === "success") {
      expect(removed.value).toBe("removed");
    }
    const gone = await workspace.engine.inspect("volume", okName);
    expect(gone.kind).toBe("success");
    if (gone.kind === "success") {
      expect(gone.value.found).toBe(false);
    }
  });

  test("DAT-25: a repository volume that a second workspace uses stays", async () => {
    const projectId = `${target.runId}aaaa`;
    const first = await makeTestWorkspace(target, { projectId });
    workspaces.push(first);
    const second = await makeTestWorkspace(target, { projectId });
    workspaces.push(second);

    const firstRemoved = await removeWorkspaceContainers(first.engine, first.id);
    expect(firstRemoved.kind).toBe("success");

    const refused = await removeRepositoryVolume(first.engine, projectId);
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("in_use");
    }

    const listed = await second.exec(["ls", "/manamurl/repo"]);
    expect(listed.exitCode).toBe(0);

    const secondRemoved = await removeWorkspaceContainers(second.engine, second.id);
    expect(secondRemoved.kind).toBe("success");

    const removed = await removeRepositoryVolume(second.engine, projectId);
    expect(removed.kind).toBe("success");
    if (removed.kind === "success") {
      expect(removed.value).toBe("removed");
    }
  });
});
