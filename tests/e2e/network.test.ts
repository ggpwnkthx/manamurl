import { expect, test } from "bun:test";
import {
  type HostEngine,
  hostEngineFacts,
  openHostEngine,
} from "../../src/controller/containers/host-engine";
import { networkLabels } from "../../src/controller/data-model/object-labels";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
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

function hasDefaultRoute(output: string): boolean {
  return output.split(/\r?\n/).some((line) => {
    const fields = line.trim().split(/\s+/);
    return fields[1] === "00000000";
  });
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
  test("EGR-1 EGR-3: an internal network has no direct route out", async () => {
    let engine: HostEngine | undefined;
    let destination: TestDestination | undefined;
    let internalNetworkName = "";
    let internalSubnet = "";
    let internalWorkspace: TestWorkspace | undefined;
    let openNetworkName = "";
    let openWorkspace: TestWorkspace | undefined;
    try {
      engine = await openEngine(target.engine);
      destination = await startTestDestination(target);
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
      internalNetworkName = created.value.name;
      internalSubnet = created.value.subnet;
      internalWorkspace = await makeTestWorkspace(target, {
        remove: ["--network none"],
        add: ["--network", internalNetworkName],
      });

      const url = `http://${destination.address}/`;
      const internalResult = await internalWorkspace.exec([
        "curl",
        "--noproxy",
        "*",
        "--connect-timeout",
        "5",
        url,
      ]);
      expect(internalResult.exitCode).toBe(7);
      const metadataResult = await internalWorkspace.exec([
        "curl",
        "--noproxy",
        "*",
        "--connect-timeout",
        "5",
        "http://169.254.169.254/",
      ]);
      expect(metadataResult.exitCode).toBe(7);

      const internalRoute = await internalWorkspace.exec(["cat", "/proc/net/route"]);
      expect(hasDefaultRoute(internalRoute.stdout)).toBe(false);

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
      const openRoute = await openWorkspace.exec(["cat", "/proc/net/route"]);
      expect(hasDefaultRoute(openRoute.stdout)).toBe(true);

      const inspected = await engine.inspect("network", internalNetworkName);
      expect(inspected.kind).toBe("success");
      if (inspected.kind === "success") {
        expect(inspected.value.found).toBe(true);
        if (inspected.value.found) {
          const report = recordOf(inspected.value.item, "the network report");
          const labels = recordOf(report.labels, "the network labels");
          expect(labels["manamurl.subnet"]).toBe(internalSubnet);
          const subnets = report.subnets;
          expect(Array.isArray(subnets)).toBe(true);
          if (Array.isArray(subnets)) {
            const values = subnets.map((entry) => recordOf(entry, "a subnet").subnet);
            expect(values).toContain(internalSubnet);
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
          if (internalWorkspace !== undefined) {
            await internalWorkspace.cleanup();
          }
        } finally {
          try {
            if (engine !== undefined && openNetworkName !== "") {
              await removeNetwork(engine, openNetworkName);
            }
          } finally {
            try {
              if (engine !== undefined && internalNetworkName !== "") {
                await removeNetwork(engine, internalNetworkName);
              }
            } finally {
              if (destination !== undefined) {
                await destination.cleanup();
              }
            }
          }
        }
      }
    }
  });

  test("EGR-4: the internal network has no name server", async () => {
    let engine: HostEngine | undefined;
    let destination: TestDestination | undefined;
    let internalNetworkName = "";
    let internalWorkspace: TestWorkspace | undefined;
    try {
      engine = await openEngine(target.engine);
      destination = await startTestDestination(target);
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
      internalNetworkName = created.value.name;
      internalWorkspace = await makeTestWorkspace(target, {
        remove: ["--network none"],
        add: ["--network", internalNetworkName],
      });

      const resolved = await internalWorkspace.exec(["getent", "hosts", "listed.test"]);
      expect(resolved.exitCode).toBe(2);

      const inspected = await engine.inspect("network", internalNetworkName);
      expect(inspected.kind).toBe("success");
      if (inspected.kind === "success") {
        expect(inspected.value.found).toBe(true);
        if (inspected.value.found) {
          const report = recordOf(inspected.value.item, "the network report");
          expect(report.dns_enabled).toBe(false);
        }
      }
    } finally {
      try {
        if (internalWorkspace !== undefined) {
          await internalWorkspace.cleanup();
        }
      } finally {
        try {
          if (engine !== undefined && internalNetworkName !== "") {
            await removeNetwork(engine, internalNetworkName);
          }
        } finally {
          if (destination !== undefined) {
            await destination.cleanup();
          }
        }
      }
    }
  });
});
