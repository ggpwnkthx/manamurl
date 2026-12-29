import { afterEach, expect, test } from "bun:test";
import { runHelper } from "../../src/controller/containers/helper-container";
import { repositoryVolumeName, workspaceNames } from "../../src/controller/data-model/object-names";
import { assertNever } from "../../src/shared/bug";
import { systemIdSource } from "../../src/shared/id-source";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

forEachTarget("helper", (target) => {
  let workspaces: TestWorkspace[] = [];

  afterEach(async () => {
    const made = workspaces;
    workspaces = [];
    for (const workspace of made) {
      await workspace.cleanup();
    }
  });

  async function helperWrites(
    workspace: TestWorkspace,
    projectId: string,
    volumes: { name: string; at: string }[],
    argv: string[],
    stdin?: string,
  ): Promise<void> {
    const result = await runHelper(workspace.engine, systemIdSource, {
      image: workspace.images.helper,
      projectId,
      volumes,
      argv,
      ...(stdin === undefined ? {} : { stdin }),
    });
    switch (result.kind) {
      case "success":
        expect(result.value.exitCode).toBe(0);
        return;
      case "failure":
        throw new Error(`the helper failed with ${result.reason}: ${result.message}`);
      case "unknown":
        throw new Error(`the helper is unknown (${result.cause}): ${result.message}`);
      default:
        return assertNever(result);
    }
  }

  test("DAT-26 DAT-28: the workspace reads the repository volume and cannot change it", async () => {
    const projectId = `${target.runId}repo`;
    const workspace = await makeTestWorkspace(target, { projectId });
    workspaces.push(workspace);
    const repo = repositoryVolumeName(projectId);

    await helperWrites(
      workspace,
      projectId,
      [{ name: repo, at: "/manamurl/repo" }],
      ["sh", "-c", "cat > /manamurl/repo/a"],
      "1",
    );

    const read = await workspace.exec(["cat", "/manamurl/repo/a"]);
    expect(read.exitCode).toBe(0);
    expect(read.stdout).toBe("1");

    const touchUser = await workspace.exec(["touch", "/manamurl/repo/b"], "59000:59000");
    expect(touchUser.exitCode).not.toBe(0);
    expect(touchUser.stderr).toContain("Read-only file system");

    const touchRoot = await workspace.exec(["touch", "/manamurl/repo/b"], "0");
    expect(touchRoot.exitCode).not.toBe(0);
    expect(touchRoot.stderr).toContain("Read-only file system");

    const writable = await makeTestWorkspace(target, {
      projectId,
      remove: [`--volume ${repo}:/manamurl/repo:ro`],
      add: ["--volume", `${repo}:/manamurl/repo`],
    });
    workspaces.push(writable);
    const allowed = await writable.exec(["touch", "/manamurl/repo/b"], "59000:59000");
    expect(allowed.exitCode).toBe(0);
  });

  test("DAT-28: the workspace cannot change its ownership record", async () => {
    const projectId = `${target.runId}own`;
    const workspace = await makeTestWorkspace(target, { projectId });
    workspaces.push(workspace);
    const owner = workspaceNames(workspace.id).ownerVolume;

    await helperWrites(
      workspace,
      projectId,
      [{ name: owner, at: "/manamurl/owner" }],
      ["sh", "-c", "printf owned > /manamurl/owner/record"],
    );

    const read = await workspace.exec(["cat", "/manamurl/owner/record"]);
    expect(read.exitCode).toBe(0);
    expect(read.stdout).toBe("owned");

    const write = await workspace.exec(["sh", "-c", "echo x > /manamurl/owner/record"]);
    expect(write.exitCode).not.toBe(0);
    const remove = await workspace.exec(["rm", "-f", "/manamurl/owner/record"]);
    expect(remove.exitCode).not.toBe(0);
    const move = await workspace.exec(["mv", "/manamurl/owner/record", "/manamurl/owner/r2"]);
    expect(move.exitCode).not.toBe(0);

    const still = await workspace.exec(["cat", "/manamurl/owner/record"]);
    expect(still.exitCode).toBe(0);
    expect(still.stdout).toBe("owned");
  });

  test("DAT-26: two projects on one host have two repository volumes", async () => {
    const firstProject = `${target.runId}one`;
    const secondProject = `${target.runId}two`;
    const first = await makeTestWorkspace(target, { projectId: firstProject });
    workspaces.push(first);
    const second = await makeTestWorkspace(target, { projectId: secondProject });
    workspaces.push(second);

    await helperWrites(
      first,
      firstProject,
      [{ name: repositoryVolumeName(firstProject), at: "/manamurl/repo" }],
      ["sh", "-c", "printf one > /manamurl/repo/a"],
    );
    await helperWrites(
      second,
      secondProject,
      [{ name: repositoryVolumeName(secondProject), at: "/manamurl/repo" }],
      ["sh", "-c", "printf two > /manamurl/repo/a"],
    );

    const firstRead = await first.exec(["cat", "/manamurl/repo/a"]);
    expect(firstRead.exitCode).toBe(0);
    expect(firstRead.stdout).toBe("one");
    const secondRead = await second.exec(["cat", "/manamurl/repo/a"]);
    expect(secondRead.exitCode).toBe(0);
    expect(secondRead.stdout).toBe("two");
  });
});
