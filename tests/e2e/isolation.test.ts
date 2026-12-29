import { afterEach, expect, test } from "bun:test";
import { forEachTarget } from "../../src/testing/e2e-target";
import {
  makeTestWorkspace,
  startTestWorkspace,
  type TestChange,
  type TestWorkspace,
} from "../../src/testing/workspace-target";

function statusField(status: string, name: string): string {
  const match = new RegExp(`^${name}:\\s*(\\S+)$`, "m").exec(status);
  if (match === null || match[1] === undefined) {
    throw new Error(`the kernel status has no ${name}`);
  }
  return match[1];
}

forEachTarget("isolation", (target) => {
  const workspaces: TestWorkspace[] = [];

  afterEach(async () => {
    for (const workspace of workspaces.splice(0)) {
      await workspace.cleanup();
    }
  });

  test("TST-12: a workspace process has no capabilities and cannot write to system files", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);

    const status = await workspace.exec(["cat", "/proc/self/status"], "59000:59000");
    expect(status.exitCode).toBe(0);
    for (const name of ["CapInh", "CapPrm", "CapEff", "CapBnd"]) {
      expect(statusField(status.stdout, name)).toBe("0000000000000000");
    }

    for (const path of [
      "/etc/passwd",
      "/usr/bin/x",
      "/opt/manamurl/x",
      "/proc/sys/kernel/hostname",
    ]) {
      const write = await workspace.exec(["sh", "-c", `echo x >> ${path}`], "59000:59000");
      expect(write.exitCode).not.toBe(0);
    }

    const rootWrite = await workspace.exec(["sh", "-c", "echo x >> /usr/bin/x"], "0:0");
    expect(rootWrite.exitCode).not.toBe(0);

    const writable = await makeTestWorkspace(target, { remove: ["--read-only"] });
    workspaces.push(writable);
    const ownerWrite = await writable.exec(["sh", "-c", "echo x >> /usr/bin/x"], "59000:59000");
    expect(ownerWrite.exitCode).toBe(0);
  });

  test("TST-12 ISO-27 ISO-29 ISO-33 ISO-40: each weaker container fails the audit", async () => {
    const rows: { change: TestChange; check: string }[] = [
      {
        change: { remove: ["--user 59000:59000"], add: ["--user", "0:0"] },
        check: "user",
      },
      { change: { remove: ["--cap-drop"] }, check: "capabilities" },
      {
        change: { remove: ["--security-opt no-new-privileges"] },
        check: "no-new-privileges",
      },
      { change: { remove: ["--read-only"] }, check: "read-only-root" },
      {
        change: { remove: ["--security-opt seccomp=/dev/stdin"] },
        check: "seccomp-profile",
      },
      { change: { add: ["--privileged"] }, check: "privileged" },
      { change: { add: ["--pid", "host"] }, check: "namespace-pid" },
      { change: { add: ["--volume", "/tmp:/host"] }, check: "mount-types" },
    ];
    expect(rows).toHaveLength(8);

    for (const row of rows) {
      const started = await startTestWorkspace(target, row.change);
      try {
        expect(started.result.kind).toBe("failure");
        if (started.result.kind === "failure") {
          expect(started.result.reason).toBe("audit_failed");
          expect(started.result.message).toContain(row.check);
        }
        expect(started.stages).toEqual([]);
      } finally {
        await started.workspace.cleanup();
      }
    }
  });
});
