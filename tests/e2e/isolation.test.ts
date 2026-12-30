import { afterEach, expect, test } from "bun:test";
import type { KernelStatus } from "../../src/shared/kernel-status";
import { parseKernelStatus } from "../../src/shared/kernel-status";
import { success } from "../../src/shared/outcome";
import { forEachTarget } from "../../src/testing/e2e-target";
import {
  makeTestWorkspace,
  type StartedWorkspace,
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
    const ownerWrite = await writable.exec(["sh", "-c", "echo x >> /usr/bin/x"], "0:0");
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

  test("ISO-35 LNK-2 LNK-3: a weaker supervisor process fails the audit", async () => {
    let weaker: StartedWorkspace | undefined;
    let good: StartedWorkspace | undefined;
    try {
      weaker = await startTestWorkspace(target, { remove: ["--cap-drop"] });
      expect(weaker.result.kind).toBe("failure");
      if (weaker.result.kind === "failure") {
        expect(weaker.result.reason).toBe("audit_failed");
        expect(weaker.result.message).toContain("kernel-capabilities");
      }
      const weakerReport = await weaker.link.request("supervisor.report", {});
      if (weakerReport.kind !== "success") {
        throw new Error(weakerReport.message);
      }
      const weakerStatus = weakerReport.value as KernelStatus;
      expect(weakerStatus.capBnd).not.toBe("0000000000000000");

      good = await startTestWorkspace(target);
      expect(good.result).toEqual(success(true));
      const report = await good.link.request("supervisor.report", {});
      if (report.kind !== "success") {
        throw new Error(report.message);
      }
      const reported = report.value as KernelStatus;

      const ps = await good.workspace.exec(["ps", "-o", "pid=", "-C", "manamurl"]);
      expect(ps.exitCode).toBe(0);
      const pid = ps.stdout.trim().split(/\s+/)[0];
      if (pid === undefined || pid === "") {
        throw new Error("the supervisor has no process identifier");
      }
      const status = await good.workspace.exec(["cat", `/proc/${pid}/status`]);
      expect(status.exitCode).toBe(0);
      const parsed = parseKernelStatus(status.stdout);
      if (parsed.kind !== "success") {
        throw new Error(parsed.message);
      }
      expect(reported).toEqual(parsed.value);
    } finally {
      if (weaker !== undefined) {
        await weaker.workspace.cleanup();
      }
      if (good !== undefined) {
        await good.workspace.cleanup();
      }
    }
  });
});
