import { afterEach, expect, test } from "bun:test";
import { createAudit } from "../../src/controller/containers/audit";
import { linkKernelReport } from "../../src/controller/containers/kernel-report";
import { runStartup, type StartupStages } from "../../src/controller/containers/startup-sequence";
import { removeWorkspaceContainers } from "../../src/controller/containers/workspace-objects";
import { type WorkspaceLink, workspaceLink } from "../../src/controller/transport/workspace-link";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { success } from "../../src/shared/outcome";
import { forEachTarget } from "../../src/testing/e2e-target";
import {
  makeTestWorkspace,
  startTestWorkspace,
  type TestWorkspace,
} from "../../src/testing/workspace-target";

async function changeContainer(
  workspace: TestWorkspace,
  command: "pause" | "unpause",
): Promise<void> {
  const result = await workspace.engine.change([command, workspace.name]);
  switch (result.kind) {
    case "success":
      return;
    case "failure":
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

function startupStages(
  workspace: TestWorkspace,
  link: WorkspaceLink,
  onAgent: () => void,
): StartupStages {
  return {
    create: async () => success([{ name: workspace.name, role: "workspace" as const }]),
    audit: createAudit({
      engine: workspace.engine,
      kernelReport: linkKernelReport(link),
      clock: systemClock,
      record: async () => success(true),
    }),
    checkout: async () => success(true),
    startAgent: async () => {
      onAgent();
      return success(true);
    },
  };
}

forEachTarget("startup-sequence", (target) => {
  const workspaces: TestWorkspace[] = [];
  const links: WorkspaceLink[] = [];

  const startLink = (workspace: TestWorkspace): WorkspaceLink => {
    const link = workspaceLink(workspace.engine, workspace.name, workspace.id, {
      clock: systemClock,
    });
    links.push(link);
    link.start();
    return link;
  };

  afterEach(async () => {
    for (const link of links.splice(0)) {
      link.close();
    }
    for (const workspace of workspaces.splice(0)) {
      await workspace.cleanup();
    }
  });

  test("ISO-24: a container that a person removed stops the start", async () => {
    const removed = await makeTestWorkspace(target);
    workspaces.push(removed);
    const removal = await removeWorkspaceContainers(removed.engine, removed.id);
    expect(removal.kind).toBe("success");

    let removedAgentCalls = 0;
    const removedLink = startLink(removed);
    const removedResult = await runStartup(
      startupStages(removed, removedLink, () => {
        removedAgentCalls += 1;
      }),
    );
    expect(removedResult.kind).toBe("failure");
    if (removedResult.kind === "failure") {
      expect(removedResult.reason).toBe("audit_failed");
    }
    expect(removedAgentCalls).toBe(0);

    const present = await makeTestWorkspace(target);
    workspaces.push(present);
    let presentAgentCalls = 0;
    const presentLink = startLink(present);
    const presentResult = await runStartup(
      startupStages(present, presentLink, () => {
        presentAgentCalls += 1;
      }),
    );
    expect(presentResult.kind).toBe("success");
    expect(presentAgentCalls).toBe(1);
  });

  test("ISO-42: a container that does not answer starts no agent", async () => {
    let auditStart = 0;
    let paused: TestWorkspace | undefined;
    try {
      const started = await startTestWorkspace(target, undefined, async (workspace) => {
        workspaces.push(workspace);
        paused = workspace;
        await changeContainer(workspace, "pause");
        auditStart = systemClock.now();
      });
      // This test measures real time: the audit waits for a paused container.
      const elapsed = systemClock.now() - auditStart;
      expect(started.result.kind).toBe("failure");
      if (started.result.kind === "failure") {
        expect(started.result.reason).toBe("audit_failed");
        expect(started.result.message).toContain("kernel-report");
      }
      expect(started.stages).toEqual([]);
      expect(elapsed).toBeLessThanOrEqual(15_000);
    } finally {
      if (paused !== undefined) {
        await changeContainer(paused, "unpause");
      }
    }
  }, 60_000);

  test("ISO-36: a correct workspace starts through the audit", async () => {
    const started = await startTestWorkspace(target, undefined, async (workspace) => {
      workspaces.push(workspace);
    });
    expect(started.result).toEqual(success(true));
    expect(started.stages).toEqual(["checkout", "agent"]);
    expect(started.audits).toHaveLength(1);
    expect(started.audits[0]?.passed).toBe(true);
  });

  test("EGR-9: the audit examines the main container and the gate", async () => {
    const started = await startTestWorkspace(target, undefined, async (workspace) => {
      workspaces.push(workspace);
    });
    expect(started.result).toEqual(success(true));
    expect(started.audits).toHaveLength(1);
    const containers = started.audits[0]?.containers ?? [];
    expect(containers.map((container) => container.role).sort()).toEqual(["egress", "workspace"]);
    for (const container of containers) {
      const check = container.checks.find((entry) => entry.id === "seccomp-profile");
      expect(check?.state).toBe("ok");
    }
  });
});
