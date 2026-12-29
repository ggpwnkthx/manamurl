import { afterEach, expect, test } from "bun:test";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function capability(status: string, field: string): string {
  const match = new RegExp(`^${field}:\\s+(\\S+)$`, "m").exec(status);
  if (match === null || match[1] === undefined) {
    throw new Error(`/proc/1/status has no ${field}`);
  }
  return match[1];
}

forEachTarget("containers", (target: E2eTarget) => {
  let workspaces: TestWorkspace[] = [];

  afterEach(async () => {
    const current = workspaces;
    workspaces = [];
    for (const workspace of current) {
      await workspace.cleanup();
    }
  });

  test("ISO-1 ISO-2: a process of the main container is user 59000 without capabilities", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);

    const uid = await workspace.exec(["id", "-u"]);
    expect(uid.exitCode).toBe(0);
    expect(uid.stdout.trim()).toBe("59000");

    const gid = await workspace.exec(["id", "-g"]);
    expect(gid.exitCode).toBe(0);
    expect(gid.stdout.trim()).toBe("59000");

    const status = await workspace.exec(["cat", "/proc/1/status"]);
    expect(status.exitCode).toBe(0);
    expect(capability(status.stdout, "CapEff")).toBe("0000000000000000");
    expect(capability(status.stdout, "CapBnd")).toBe("0000000000000000");

    const without = await makeTestWorkspace(target, { remove: ["--cap-drop"] });
    workspaces.push(without);
    const withoutStatus = await without.exec(["cat", "/proc/1/status"]);
    expect(withoutStatus.exitCode).toBe(0);
    expect(capability(withoutStatus.stdout, "CapBnd")).not.toBe("0000000000000000");
  });

  test("ISO-3: the root file system refuses a write also for user 0 of the container", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const refused = await workspace.exec(["touch", "/usr/x"], "0");
    expect(refused.exitCode).toBe(1);
    expect(refused.stderr).toContain("Read-only file system");

    const without = await makeTestWorkspace(target, { remove: ["--read-only"] });
    workspaces.push(without);
    const allowed = await without.exec(["touch", "/usr/x"], "0");
    expect(allowed.exitCode).toBe(0);
  });
});
