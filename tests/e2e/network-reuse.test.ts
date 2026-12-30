import { expect, test } from "bun:test";
import {
  type HostEngine,
  hostEngineFacts,
  openHostEngine,
} from "../../src/controller/containers/host-engine";
import { networkLabels } from "../../src/controller/data-model/object-labels";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import { readEngineFacts } from "../../src/controller/hosts/engine-facts";
import { readSystemFacts } from "../../src/controller/hosts/system-facts";
import { createNetwork } from "../../src/controller/network-access/workspace-network";
import { systemIdSource } from "../../src/shared/id-source";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

async function openEngine(access: EngineAccess): Promise<HostEngine> {
  const engineFacts = await readEngineFacts(access);
  if (engineFacts.kind !== "success") {
    throw new Error(engineFacts.message);
  }
  const systemFacts = await readSystemFacts(access.route, access.clock);
  if (systemFacts.kind !== "success") {
    throw new Error(systemFacts.message);
  }
  const facts = hostEngineFacts(engineFacts.value, systemFacts.value);
  if (facts.kind !== "success") {
    throw new Error(facts.message);
  }
  return openHostEngine(access, facts.value);
}

async function removeNetwork(engine: HostEngine, name: string): Promise<void> {
  const removed = await engine.change(["network", "rm", name]);
  if (removed.kind === "failure" && removed.reason !== "absent") {
    throw new Error(removed.message);
  }
  if (removed.kind === "unknown") {
    throw new Error(removed.message);
  }
}

function reportRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return value as Record<string, unknown>;
}

function reportId(value: unknown): string {
  const report = reportRecord(value, "the network report");
  const id = report.id ?? report.Id;
  if (typeof id !== "string") {
    throw new Error("the network report has no id");
  }
  return id;
}

forEachTarget("network reuse", (target) => {
  test("EGR-41 EGR-42: a prepared network with a direct route is refused", async () => {
    let engine: HostEngine | undefined;
    let workspace: TestWorkspace | undefined;
    let preparedNetwork: string | undefined;
    try {
      engine = await openEngine(target.engine);
      const badId = `${target.runId}bad`;
      const badNames = workspaceNames(badId);
      const created = await createNetwork(engine, systemIdSource, {
        name: badNames.network,
        internal: false,
        labels: (subnet) =>
          networkLabels({
            workspaceId: badId,
            projectId: `${target.runId}aaaa`,
            subnet,
          }),
      });
      if (created.kind !== "success") {
        throw new Error(created.message);
      }
      preparedNetwork = created.value.name;

      let thrown: Error | undefined;
      try {
        const badWorkspace = await makeTestWorkspace(target, { id: badId });
        await badWorkspace.cleanup();
      } catch (error) {
        thrown = error instanceof Error ? error : new Error(String(error));
      }
      expect(thrown?.message).toContain("the property internal is false and not true");
      const container = await engine.inspect("container", badNames.main);
      expect(container.kind).toBe("success");
      if (container.kind === "success") {
        expect(container.value.found).toBe(false);
      }

      const goodId = `${target.runId}good`;
      const goodNames = workspaceNames(goodId);
      workspace = await makeTestWorkspace(target, { id: goodId });
      const before = await engine.inspect("network", goodNames.network);
      expect(before.kind).toBe("success");
      if (before.kind !== "success" || !before.value.found) {
        throw new Error("the workspace network is absent before replace");
      }
      const firstId = reportId(before.value.item);

      await workspace.replace();

      const after = await engine.inspect("network", goodNames.network);
      expect(after.kind).toBe("success");
      if (after.kind !== "success" || !after.value.found) {
        throw new Error("the workspace network is absent after replace");
      }
      expect(reportId(after.value.item)).toBe(firstId);
    } finally {
      try {
        if (workspace !== undefined) {
          await workspace.cleanup();
        }
      } finally {
        if (engine !== undefined && preparedNetwork !== undefined) {
          await removeNetwork(engine, preparedNetwork);
        }
      }
    }
  });
});
