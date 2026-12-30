import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  type HostEngine,
  hostEngineFacts,
  openHostEngine,
} from "../../src/controller/containers/host-engine";
import { networkLabels } from "../../src/controller/data-model/object-labels";
import { changeEngine, type EngineAccess } from "../../src/controller/engine-results/engine";
import { readEngineFacts } from "../../src/controller/hosts/engine-facts";
import { readSystemFacts } from "../../src/controller/hosts/system-facts";
import { createNetwork } from "../../src/controller/network-access/workspace-network";
import { systemIdSource } from "../../src/shared/id-source";
import { forEachTarget } from "../../src/testing/e2e-target";
import { startTestDestination, type TestDestination } from "../../src/testing/test-destination";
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

function recordOf(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${what} is not an object`);
  }
  return value as Record<string, unknown>;
}

async function removeNetworkWithAccess(access: EngineAccess, name: string): Promise<void> {
  const removed = await changeEngine(access, {
    args: ["network", "rm", name],
  });
  if (removed.kind === "failure") {
    throw new Error(removed.message);
  }
  if (removed.kind === "unknown") {
    throw new Error(removed.message);
  }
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

forEachTarget("workspace network", (target) => {
  let engineAccess: EngineAccess | undefined;
  let engine: HostEngine | undefined;
  let workspace: TestWorkspace | undefined;
  let networkName = "";
  let networkSubnet = "";

  beforeAll(async () => {
    engineAccess = target.engine;
    engine = await openEngine(engineAccess);
    const created = await createNetwork(engine, systemIdSource, {
      name: `manamurl-net-${target.runId}-internal`,
      internal: true,
      labels: (subnet) =>
        networkLabels({
          workspaceId: `ws-${target.runId}`,
          projectId: `proj-${target.runId}`,
          subnet,
        }),
    });
    if (created.kind !== "success") {
      throw new Error(created.message);
    }
    networkName = created.value.name;
    networkSubnet = created.value.subnet;
    workspace = await makeTestWorkspace(target, {
      remove: ["--network none"],
      add: ["--network", networkName],
    });
  });

  afterAll(async () => {
    try {
      if (workspace !== undefined) {
        await workspace.cleanup();
      }
    } finally {
      if (engineAccess !== undefined && networkName !== "") {
        await removeNetworkWithAccess(engineAccess, networkName);
      }
    }
  });

  test("EGR-1 EGR-3: an internal network has no direct route out", async () => {
    let destination: TestDestination | undefined;
    let openWorkspace: TestWorkspace | undefined;
    let openNetworkName = "";
    try {
      if (workspace === undefined || engine === undefined) {
        throw new Error("the shared workspace is not ready");
      }
      destination = await startTestDestination(target);
      const url = `http://${destination.address}/`;
      const internalResult = await workspace.exec([
        "curl",
        "--noproxy",
        "*",
        "--connect-timeout",
        "5",
        url,
      ]);
      expect(internalResult.exitCode).toBe(7);
      const metadataResult = await workspace.exec([
        "curl",
        "--noproxy",
        "*",
        "--connect-timeout",
        "5",
        "http://169.254.169.254/",
      ]);
      expect(metadataResult.exitCode).toBe(7);

      const openCreated = await createNetwork(engine, systemIdSource, {
        name: `manamurl-net-${target.runId}-open`,
        internal: false,
        labels: (subnet) =>
          networkLabels({
            workspaceId: `ws-${target.runId}-open`,
            projectId: `proj-${target.runId}`,
            subnet,
          }),
      });
      if (openCreated.kind !== "success") {
        throw new Error(openCreated.message);
      }
      openNetworkName = openCreated.value.name;
      openWorkspace = await makeTestWorkspace(target, {
        remove: ["--network none"],
        add: ["--network", openNetworkName],
      });
      const openResult = await openWorkspace.exec([
        "curl",
        "--noproxy",
        "*",
        "--connect-timeout",
        "5",
        url,
      ]);
      expect(openResult.exitCode).toBe(0);
      expect(openResult.stdout).toContain("destination 80");

      const inspected = await engine.inspect("network", networkName);
      expect(inspected.kind).toBe("success");
      if (inspected.kind === "success") {
        expect(inspected.value.found).toBe(true);
        if (inspected.value.found) {
          const report = recordOf(inspected.value.item, "the network report");
          const labels = recordOf(report.labels, "the network labels");
          expect(labels["manamurl.subnet"]).toBe(networkSubnet);
          const subnets = report.subnets;
          expect(Array.isArray(subnets)).toBe(true);
          if (Array.isArray(subnets)) {
            const values = subnets.map((entry) => recordOf(entry, "a subnet").subnet);
            expect(values).toContain(networkSubnet);
          }
        }
      }
    } finally {
      try {
        if (openWorkspace !== undefined) {
          await openWorkspace.cleanup();
        }
      } finally {
        try {
          if (engine !== undefined && openNetworkName !== "") {
            await removeNetwork(engine, openNetworkName);
          }
        } finally {
          if (destination !== undefined) {
            await destination.cleanup();
          }
        }
      }
    }
  });

  test("EGR-4: the internal network has no name server", async () => {
    let destination: TestDestination | undefined;
    try {
      if (workspace === undefined || engine === undefined) {
        throw new Error("the shared workspace is not ready");
      }
      destination = await startTestDestination(target);
      const resolved = await workspace.exec(["getent", "hosts", "listed.test"]);
      expect(resolved.exitCode).toBe(2);

      const inspected = await engine.inspect("network", networkName);
      expect(inspected.kind).toBe("success");
      if (inspected.kind === "success") {
        expect(inspected.value.found).toBe(true);
        if (inspected.value.found) {
          const report = recordOf(inspected.value.item, "the network report");
          expect(report.dns_enabled).toBe(false);
        }
      }
    } finally {
      if (destination !== undefined) {
        await destination.cleanup();
      }
    }
  });
});
