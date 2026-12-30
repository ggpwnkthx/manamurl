import { afterEach, expect, test } from "bun:test";
import {
  type AuditCheck,
  auditReport,
  readAuditReport,
} from "../../src/controller/containers/audit-report";
import { checkDeviceMounts } from "../../src/controller/containers/device-mounts";
import {
  auditKernel,
  type KernelReportSource,
  linkKernelReport,
} from "../../src/controller/containers/kernel-report";
import { type WorkspaceLink, workspaceLink } from "../../src/controller/transport/workspace-link";
import { systemClock } from "../../src/shared/clock";
import { parseKernelStatus } from "../../src/shared/kernel-status";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function stateOf(checks: AuditCheck[], id: string): string {
  const check = checks.find((entry) => entry.id === id);
  if (check === undefined) {
    throw new Error(`the audit has no check ${id}`);
  }
  return check.state;
}

async function auditOf(workspace: TestWorkspace): Promise<AuditCheck[]> {
  const read = await readAuditReport(workspace.engine, workspace.name);
  if (read.kind !== "success") {
    throw new Error(read.message);
  }
  return auditReport("workspace", read.value.report);
}

async function deviceCheckOf(workspace: TestWorkspace): Promise<AuditCheck> {
  const read = await readAuditReport(workspace.engine, workspace.name);
  if (read.kind !== "success") {
    throw new Error(read.message);
  }
  const result = await checkDeviceMounts(workspace.engine, "workspace", read.value.raw);
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

forEachTarget("audit", (target) => {
  const workspaces: TestWorkspace[] = [];
  const links: WorkspaceLink[] = [];

  const kernelReportFor = (workspace: TestWorkspace): KernelReportSource => {
    const link = workspaceLink(workspace.engine, workspace.name, workspace.id, {
      clock: systemClock,
    });
    links.push(link);
    link.start();
    return linkKernelReport(link);
  };

  afterEach(async () => {
    for (const link of links.splice(0)) {
      link.close();
    }
    for (const workspace of workspaces.splice(0)) {
      await workspace.cleanup();
    }
  });

  test("ISO-25 ISO-26: the audit sees a weaker container on the engine", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const goodChecks = await auditOf(workspace);
    expect(stateOf(goodChecks, "privileged")).toBe("ok");
    expect(stateOf(goodChecks, "user")).toBe("ok");

    const privileged = await makeTestWorkspace(target, { add: ["--privileged"] });
    workspaces.push(privileged);
    const privilegedChecks = await auditOf(privileged);
    expect(stateOf(privilegedChecks, "privileged")).toBe("fail");

    const withoutUser = await makeTestWorkspace(target, {
      remove: ["--user 59000:59000"],
      add: ["--user", "0:0"],
    });
    workspaces.push(withoutUser);
    const userChecks = await auditOf(withoutUser);
    expect(stateOf(userChecks, "user")).toBe("fail");
  });

  test("ISO-30: the audit sees a bind mount on the engine", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const goodChecks = await auditOf(workspace);
    expect(stateOf(goodChecks, "mount-types")).toBe("ok");
    expect(stateOf(goodChecks, "sockets")).toBe("ok");

    const bindMount = await makeTestWorkspace(target, {
      add: ["--volume", "/tmp:/host"],
    });
    workspaces.push(bindMount);
    const bindChecks = await auditOf(bindMount);
    expect(stateOf(bindChecks, "mount-types")).toBe("fail");
    const mountCheck = bindChecks.find((entry) => entry.id === "mount-types");
    if (mountCheck === undefined) {
      throw new Error("the audit has no check mount-types");
    }
    expect(mountCheck.found).toBe("bind /tmp /host");
  });

  test("ISO-29 ISO-33 ISO-34: the audit sees the three weaker containers on the engine", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const goodChecks = await auditOf(workspace);
    expect(stateOf(goodChecks, "no-new-privileges")).toBe("ok");
    expect(stateOf(goodChecks, "read-only-root")).toBe("ok");
    expect(stateOf(goodChecks, "devices")).toBe("ok");

    const withoutNoNewPrivileges = await makeTestWorkspace(target, {
      remove: ["--security-opt no-new-privileges"],
    });
    workspaces.push(withoutNoNewPrivileges);
    const noNewPrivilegesChecks = await auditOf(withoutNoNewPrivileges);
    expect(stateOf(noNewPrivilegesChecks, "no-new-privileges")).toBe("fail");

    const writableRoot = await makeTestWorkspace(target, { remove: ["--read-only"] });
    workspaces.push(writableRoot);
    const writableRootChecks = await auditOf(writableRoot);
    expect(stateOf(writableRootChecks, "read-only-root")).toBe("fail");
  });

  test("ISO-34: the audit sees a device on the engine", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const goodCheck = await deviceCheckOf(workspace);
    expect(goodCheck.state).toBe("ok");

    const withDevice = await makeTestWorkspace(target, {
      add: ["--device", "/dev/null:/dev/test"],
    });
    workspaces.push(withDevice);
    const deviceCheck = await deviceCheckOf(withDevice);
    expect(deviceCheck.state).toBe("fail");
    expect(deviceCheck.found).toBe("/dev/null /dev/test");
  });

  test("ISO-35 ISO-37 ISO-38: the kernel shows a weaker container", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const readStatus = kernelReportFor(workspace);
    const status = await readStatus(workspace.name);
    if (status.kind !== "success") {
      throw new Error(status.message);
    }
    const goodChecks = auditKernel(status.value);
    expect(stateOf(goodChecks, "kernel-capabilities")).toBe("ok");
    expect(stateOf(goodChecks, "kernel-no-new-privileges")).toBe("ok");
    expect(stateOf(goodChecks, "kernel-seccomp")).toBe("ok");

    const ps = await workspace.exec(["ps", "-o", "pid=", "-C", "manamurl"]);
    expect(ps.exitCode).toBe(0);
    const pid = ps.stdout.trim().split(/\s+/)[0];
    if (pid === undefined || pid === "") {
      throw new Error("the supervisor has no process identifier");
    }
    const direct = await workspace.exec(["cat", `/proc/${pid}/status`]);
    expect(direct.exitCode).toBe(0);
    const parsedDirect = parseKernelStatus(direct.stdout);
    if (parsedDirect.kind !== "success") {
      throw new Error(parsedDirect.message);
    }
    expect(status.value).toEqual(parsedDirect.value);

    const withoutCapDrop = await makeTestWorkspace(target, { remove: ["--cap-drop"] });
    workspaces.push(withoutCapDrop);
    const readWithoutCapDrop = kernelReportFor(withoutCapDrop);
    const withoutCapDropStatus = await readWithoutCapDrop(withoutCapDrop.name);
    if (withoutCapDropStatus.kind !== "success") {
      throw new Error(withoutCapDropStatus.message);
    }
    expect(stateOf(auditKernel(withoutCapDropStatus.value), "kernel-capabilities")).toBe("fail");

    const withoutNoNewPrivileges = await makeTestWorkspace(target, {
      remove: ["--security-opt no-new-privileges"],
    });
    workspaces.push(withoutNoNewPrivileges);
    const readWithoutNoNewPrivileges = kernelReportFor(withoutNoNewPrivileges);
    const withoutNoNewPrivilegesStatus = await readWithoutNoNewPrivileges(
      withoutNoNewPrivileges.name,
    );
    if (withoutNoNewPrivilegesStatus.kind !== "success") {
      throw new Error(withoutNoNewPrivilegesStatus.message);
    }
    expect(
      stateOf(auditKernel(withoutNoNewPrivilegesStatus.value), "kernel-no-new-privileges"),
    ).toBe("fail");
  });

  test("ISO-32: the audit sees a namespace of the host on the engine", async () => {
    const pid = await makeTestWorkspace(target, { add: ["--pid", "host"] });
    workspaces.push(pid);
    expect(stateOf(await auditOf(pid), "namespace-pid")).toBe("fail");

    const ipc = await makeTestWorkspace(target, { add: ["--ipc", "host"] });
    workspaces.push(ipc);
    expect(stateOf(await auditOf(ipc), "namespace-ipc")).toBe("fail");

    const uts = await makeTestWorkspace(target, { add: ["--uts", "host"] });
    workspaces.push(uts);
    expect(stateOf(await auditOf(uts), "namespace-uts")).toBe("fail");

    const network = await makeTestWorkspace(target, {
      remove: ["--network none"],
      add: ["--network", "host"],
    });
    workspaces.push(network);
    expect(stateOf(await auditOf(network), "namespace-network")).toBe("fail");
  });
});

forEachTarget("audit-capabilities", (target) => {
  const workspaces: TestWorkspace[] = [];

  afterEach(async () => {
    for (const workspace of workspaces.splice(0)) {
      await workspace.cleanup();
    }
  });

  test("ISO-27 ISO-28: the audit sees capabilities on the engine", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);
    const goodChecks = await auditOf(workspace);
    expect(stateOf(goodChecks, "capabilities")).toBe("ok");

    const withoutDrop = await makeTestWorkspace(target, { remove: ["--cap-drop"] });
    workspaces.push(withoutDrop);
    const withoutDropChecks = await auditOf(withoutDrop);
    expect(stateOf(withoutDropChecks, "capabilities")).toBe("fail");

    const added = await makeTestWorkspace(target, { add: ["--cap-add", "SYS_ADMIN"] });
    workspaces.push(added);
    const addedChecks = await auditOf(added);
    expect(stateOf(addedChecks, "capabilities")).toBe("fail");
  });
});
