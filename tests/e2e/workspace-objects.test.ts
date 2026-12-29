import { afterEach, expect, test } from "bun:test";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function containerId(item: unknown): string {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    throw new Error("the engine report is not an object");
  }
  const id = (item as Record<string, unknown>).Id;
  if (typeof id !== "string") {
    throw new Error("the engine report has no Id");
  }
  return id;
}

forEachTarget("workspace-objects", (target) => {
  const workspaces: TestWorkspace[] = [];

  afterEach(async () => {
    const made = workspaces.splice(0);
    for (const workspace of made) {
      await workspace.cleanup();
    }
  });

  test("DAT-27: files in the volumes stay when the containers are replaced", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const writeHome = await workspace.exec(["sh", "-c", "printf 1 > /home/agent/record"]);
    expect(writeHome.exitCode).toBe(0);
    const writeCode = await workspace.exec(["sh", "-c", "printf 1 > /workspace/a"]);
    expect(writeCode.exitCode).toBe(0);

    const before = await workspace.engine.inspect("container", workspace.name);
    expect(before.kind).toBe("success");
    if (before.kind !== "success") {
      throw new Error(before.message);
    }
    expect(before.value.found).toBe(true);
    if (!before.value.found) {
      throw new Error(`the engine has no report for ${workspace.name}`);
    }
    const firstId = containerId(before.value.item);

    await workspace.replace();

    const after = await workspace.engine.inspect("container", workspace.name);
    expect(after.kind).toBe("success");
    if (after.kind !== "success") {
      throw new Error(after.message);
    }
    expect(after.value.found).toBe(true);
    if (!after.value.found) {
      throw new Error(`the engine has no report for ${workspace.name}`);
    }
    const secondId = containerId(after.value.item);
    expect(secondId).not.toBe(firstId);

    const readHome = await workspace.exec(["cat", "/home/agent/record"]);
    expect(readHome.exitCode).toBe(0);
    expect(readHome.stdout).toBe("1");
    const readCode = await workspace.exec(["cat", "/workspace/a"]);
    expect(readCode.exitCode).toBe(0);
    expect(readCode.stdout).toBe("1");
  });
});
