import { afterEach, expect, test } from "bun:test";
import type { ContainerSpec } from "../../src/controller/containers/container-spec";
import { createContainer } from "../../src/controller/containers/create-container";
import { mainContainerSpec } from "../../src/controller/containers/main-container";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function objectRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return value as Record<string, unknown>;
}

async function mountType(workspace: TestWorkspace, at: string): Promise<unknown> {
  const inspected = await workspace.engine.inspect("container", workspace.name);
  expect(inspected.kind).toBe("success");
  if (inspected.kind !== "success") {
    throw new Error(inspected.message);
  }
  expect(inspected.value.found).toBe(true);
  if (!inspected.value.found) {
    throw new Error(`the engine has no report for ${workspace.name}`);
  }
  const report = objectRecord(inspected.value.item, "the engine report");
  const mounts = report.Mounts;
  if (!Array.isArray(mounts)) {
    throw new Error("the engine report has no Mounts");
  }
  for (const mount of mounts) {
    const entry = objectRecord(mount, "a mount");
    if (entry.Destination === at) {
      return entry.Type;
    }
  }
  return undefined;
}

forEachTarget("volumes", (target) => {
  const workspaces: TestWorkspace[] = [];

  afterEach(async () => {
    const made = workspaces.splice(0);
    for (const workspace of made) {
      await workspace.cleanup();
    }
  });

  test("ISO-12 ISO-13: the code and the home volume keep files when the container goes", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const writeCode = await workspace.exec(["sh", "-c", "printf 1 > /workspace/a"]);
    expect(writeCode.exitCode).toBe(0);
    const writeHome = await workspace.exec(["sh", "-c", "printf 1 > /home/agent/b"]);
    expect(writeHome.exitCode).toBe(0);

    await workspace.replace();

    const readCode = await workspace.exec(["cat", "/workspace/a"]);
    expect(readCode.exitCode).toBe(0);
    expect(readCode.stdout).toBe("1");
    const readHome = await workspace.exec(["cat", "/home/agent/b"]);
    expect(readHome.exitCode).toBe(0);
    expect(readHome.stdout).toBe("1");

    expect(await mountType(workspace, "/workspace")).toBe("volume");
    expect(await mountType(workspace, "/home/agent")).toBe("volume");
  });

  test("ISO-10: the engine takes a path as a bind mount, thus the check is necessary", async () => {
    const workspace = await makeTestWorkspace(target, { add: ["--volume", "/etc:/x"] });
    workspaces.push(workspace);

    expect(await mountType(workspace, "/x")).toBe("bind");

    const badSpec: ContainerSpec = {
      ...mainContainerSpec({
        workspaceId: workspace.id,
        projectId: `${target.runId}aaaa`,
        image: workspace.images.workspace,
        limits: { processes: 1 },
        configLabel: {},
        network: { kind: "none" },
        env: {},
      }),
      name: `${workspace.name}-bad`,
      volumes: [{ name: "/etc", at: "/x", readOnly: false }],
    };
    const created = await createContainer(workspace.engine, badSpec);
    expect(created.kind).toBe("failure");
    if (created.kind === "failure") {
      expect(created.reason).toBe("bad_volume");
    }
    const inspected = await workspace.engine.inspect("container", badSpec.name);
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success") {
      expect(inspected.value.found).toBe(false);
    }
  });
});
