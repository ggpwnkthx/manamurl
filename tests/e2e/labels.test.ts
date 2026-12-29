import { afterEach, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { workspaceLabels } from "../../src/controller/data-model/object-labels";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

forEachTarget("labels", (target) => {
  const workspaces: TestWorkspace[] = [];

  afterEach(async () => {
    const made = workspaces.splice(0);
    for (const workspace of made) {
      await workspace.cleanup();
    }
  });

  test("DAT-20 DAT-21: the objects on the engine have the names and labels", async () => {
    const workspace = await makeTestWorkspace(target, { displayName: "shop-fix" });
    workspaces.push(workspace);
    const projectId = `${target.runId}aaaa`;

    const container = await inspectObject(target.engine, {
      kind: "container",
      name: workspace.name,
    });
    expect(container.kind).toBe("success");
    if (container.kind !== "success") {
      throw new Error(container.message);
    }
    expect(container.value.found).toBe(true);
    if (!container.value.found) {
      throw new Error(`the engine has no report for ${workspace.name}`);
    }
    const expectedContainer = workspaceLabels({
      workspaceId: workspace.id,
      projectId,
      role: "workspace",
    });
    for (const [key, value] of Object.entries(expectedContainer)) {
      expect(container.value.item.labels[key]).toBe(value);
    }
    expect(container.value.item.labels["manamurl.config"]).toBeDefined();
    expect(container.value.item.name).not.toContain("shop-fix");
    expect(workspace.name).not.toContain("shop-fix");

    for (const volumeName of [workspace.volumes.code, workspace.volumes.home]) {
      const volume = await inspectObject(target.engine, { kind: "volume", name: volumeName });
      expect(volume.kind).toBe("success");
      if (volume.kind !== "success") {
        throw new Error(volume.message);
      }
      expect(volume.value.found).toBe(true);
      if (!volume.value.found) {
        throw new Error(`the engine has no report for ${volumeName}`);
      }
      expect(volume.value.item.labels).toEqual(
        workspaceLabels({ workspaceId: workspace.id, projectId }),
      );
      expect(volume.value.item.name).not.toContain("shop-fix");
    }
  });

  test("DAT-22: a known secret text is in no label", async () => {
    const secretText = randomBytes(16).toString("hex");
    const workspace = await makeTestWorkspace(target, {
      add: ["--env", `TOKEN=${secretText}`],
    });
    workspaces.push(workspace);

    const printed = await workspace.exec(["printenv", "TOKEN"]);
    expect(printed.exitCode).toBe(0);
    expect(printed.stdout.trim()).toBe(secretText);

    const objects = [
      { kind: "container" as const, name: workspace.name },
      { kind: "volume" as const, name: workspace.volumes.code },
      { kind: "volume" as const, name: workspace.volumes.home },
    ];
    for (const object of objects) {
      const inspected = await inspectObject(target.engine, object);
      expect(inspected.kind).toBe("success");
      if (inspected.kind !== "success") {
        throw new Error(inspected.message);
      }
      expect(inspected.value.found).toBe(true);
      if (!inspected.value.found) {
        throw new Error(`the engine has no report for ${object.name}`);
      }
      for (const value of Object.values(inspected.value.item.labels)) {
        expect(value).not.toContain(secretText);
      }
    }
  });
});
