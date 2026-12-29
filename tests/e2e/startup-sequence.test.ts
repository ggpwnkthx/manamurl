import { afterEach, expect, test } from "bun:test";
import { createAudit } from "../../src/controller/containers/audit";
import { execKernelReport } from "../../src/controller/containers/kernel-report";
import { runStartup, type StartupStages } from "../../src/controller/containers/startup-sequence";
import { removeWorkspaceContainers } from "../../src/controller/containers/workspace-objects";
import { systemClock } from "../../src/shared/clock";
import { success } from "../../src/shared/outcome";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function startupStages(workspace: TestWorkspace, onAgent: () => void): StartupStages {
  return {
    create: async () => success([{ name: workspace.name, role: "workspace" as const }]),
    audit: createAudit({
      engine: workspace.engine,
      kernelReport: execKernelReport(workspace.engine),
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

  afterEach(async () => {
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
    const removedResult = await runStartup(
      startupStages(removed, () => {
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
    const presentResult = await runStartup(
      startupStages(present, () => {
        presentAgentCalls += 1;
      }),
    );
    expect(presentResult.kind).toBe("success");
    expect(presentAgentCalls).toBe(1);
  });
});
