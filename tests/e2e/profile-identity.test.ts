import { afterEach, expect, test } from "bun:test";
import type { ContainerSpec } from "../../src/controller/containers/container-spec";
import { createContainer, startContainer } from "../../src/controller/containers/create-container";
import { checkProfileIdentity } from "../../src/controller/containers/profile-identity";
import { profileFor } from "../../src/controller/containers/seccomp-profile";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

async function inspectReport(engine: TestWorkspace["engine"], name: string): Promise<unknown> {
  const inspected = await engine.inspect("container", name);
  if (inspected.kind !== "success") {
    throw new Error(inspected.message);
  }
  if (!inspected.value.found) {
    throw new Error(`there is no container ${name}`);
  }
  return inspected.value.item;
}

forEachTarget("profile-identity", (target) => {
  const workspaces: TestWorkspace[] = [];

  afterEach(async () => {
    for (const workspace of workspaces.splice(0)) {
      await workspace.cleanup();
    }
  });

  test("ISO-40: a container of the controller has the exact profile", async () => {
    const workspace = await makeTestWorkspace(target);
    workspaces.push(workspace);

    const mainReport = await inspectReport(workspace.engine, workspace.name);
    const mainCheck = await checkProfileIdentity(workspace.engine, "workspace", mainReport);
    expect(mainCheck.kind).toBe("success");

    const spec: ContainerSpec = {
      name: `${target.runId}egress`,
      role: "egress",
      image: workspace.images.workspace,
      command: ["tini", "--", "sleep", "infinity"],
      network: { kind: "none" },
      volumes: [],
      tmpfs: [{ at: "/tmp" }],
      limits: { processes: 64 },
      labels: {},
      env: {},
    };
    const created = await createContainer(workspace.engine, spec);
    expect(created.kind).toBe("success");
    try {
      const started = await startContainer(workspace.engine, spec.name);
      expect(started.kind).toBe("success");
      const egressReport = await inspectReport(workspace.engine, spec.name);
      const egressCheck = await checkProfileIdentity(workspace.engine, "egress", egressReport);
      expect(egressCheck.kind).toBe("success");
    } finally {
      await workspace.engine.change(["rm", "--force", spec.name]);
    }
  });

  test("ISO-40: a container with one more permitted call is refused", async () => {
    const base = profileFor("workspace", "x86_64");
    if (base.kind !== "success") {
      throw new Error(base.message);
    }
    const extended = {
      ...base.value,
      syscalls: [...base.value.syscalls, { names: ["unshare"], action: "SCMP_ACT_ALLOW" }],
    };
    const changedWorkspace = await makeTestWorkspace(target, {
      profile: JSON.stringify(extended),
    });
    workspaces.push(changedWorkspace);
    const changedReport = await inspectReport(changedWorkspace.engine, changedWorkspace.name);
    const changedCheck = await checkProfileIdentity(
      changedWorkspace.engine,
      "workspace",
      changedReport,
    );
    expect(changedCheck.kind).toBe("failure");
    if (changedCheck.kind === "failure") {
      expect(changedCheck.reason).toBe("different_profile");
    }

    const withoutEvidence = await makeTestWorkspace(target, {
      remove: ["--security-opt seccomp=/dev/stdin"],
    });
    workspaces.push(withoutEvidence);
    const noEvidenceReport = await inspectReport(withoutEvidence.engine, withoutEvidence.name);
    const noEvidenceCheck = await checkProfileIdentity(
      withoutEvidence.engine,
      "workspace",
      noEvidenceReport,
    );
    expect(noEvidenceCheck.kind).not.toBe("success");
  });
});
