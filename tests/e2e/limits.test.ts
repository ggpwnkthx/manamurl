import { afterEach, expect, test } from "bun:test";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function objectRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return value as Record<string, unknown>;
}

function mountLine(mounts: string, path: string): string {
  const line = mounts.split("\n").find((entry) => entry.split(" ")[1] === path);
  if (line === undefined) {
    throw new Error(`/proc/mounts has no line for ${path}`);
  }
  return line;
}

forEachTarget("limits", (target) => {
  let workspaces: TestWorkspace[] = [];

  afterEach(async () => {
    const made = workspaces;
    workspaces = [];
    for (const workspace of made) {
      await workspace.cleanup();
    }
  });

  test("ISO-14 ISO-16 ISO-17: a program runs on each tmpfs", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const mounts = await workspace.exec(["cat", "/proc/mounts"]);
    expect(mounts.exitCode).toBe(0);

    for (const path of ["/tmp", "/var/tmp", "/run"]) {
      const ran = await workspace.exec(["sh", "-c", `cp /bin/true ${path}/t && ${path}/t`]);
      expect(ran.exitCode).toBe(0);

      const line = mountLine(mounts.stdout, path);
      const fields = line.split(" ");
      expect(fields[2]).toBe("tmpfs");
      const options = (fields[3] ?? "").split(",");
      expect(options).toContain("nosuid");
      expect(options).toContain("nodev");
      expect(options).not.toContain("noexec");
    }
  });

  test("ISO-15: a write above 64 MiB to /run fails", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const refused = await workspace.exec(["dd", "if=/dev/zero", "of=/run/x", "bs=1M", "count=65"]);
    expect(refused.exitCode).toBe(1);
    expect(refused.stderr).toContain("No space left on device");

    const larger = await makeTestWorkspace(target, {
      remove: ["--tmpfs /run:rw,exec,nosuid,nodev,mode=1777,size=64m"],
      add: ["--tmpfs", "/run:rw,exec,nosuid,nodev,mode=1777,size=128m"],
    });
    workspaces.push(larger);
    const allowed = await larger.exec(["dd", "if=/dev/zero", "of=/run/x", "bs=1M", "count=65"]);
    expect(allowed.exitCode).toBe(0);
  });

  test("ISO-18 ISO-19 ISO-20: the engine and the kernel have the limits", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);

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
    const hostConfig = objectRecord(report.HostConfig, "the HostConfig");
    expect(hostConfig.PidsLimit).toBe(512);
    expect(hostConfig.Memory).toBe(1073741824);
    expect(hostConfig.NanoCpus).toBe(1500000000);

    const pidsMax = await workspace.exec(["cat", "/sys/fs/cgroup/pids.max"]);
    expect(pidsMax.exitCode).toBe(0);
    expect(pidsMax.stdout.trim()).toBe("512");
  });
});
