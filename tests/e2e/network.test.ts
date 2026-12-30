import { afterAll, beforeAll, expect, test } from "bun:test";
import { auditReport, readAuditReport } from "../../src/controller/containers/audit-report";
import {
  type HostEngine,
  hostEngineFacts,
  openHostEngine,
} from "../../src/controller/containers/host-engine";
import { networkLabels, workspaceLabels } from "../../src/controller/data-model/object-labels";
import { OUT_NETWORK } from "../../src/controller/data-model/object-names";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import { readEngineFacts } from "../../src/controller/hosts/engine-facts";
import { readSystemFacts } from "../../src/controller/hosts/system-facts";
import {
  createGate,
  ensureOutNetwork,
  GATE_OFFSET,
  MAIN_OFFSET,
} from "../../src/controller/network-access/gate-container";
import { addressAt, createNetwork } from "../../src/controller/network-access/workspace-network";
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
  let targetEngine: EngineAccess | undefined;
  const cleanupObjects: { kind: "container" | "network"; name: string }[] = [];

  beforeAll(() => {
    targetEngine = target.engine;
  });

  afterAll(async () => {
    const access = targetEngine;
    if (access === undefined) {
      return;
    }
    const engine = await openEngine(access);
    for (const object of cleanupObjects.splice(0).reverse()) {
      if (object.kind === "container") {
        await engine.change(["rm", "--force", object.name]);
      } else {
        await removeNetwork(engine, object.name);
      }
    }
  });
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
  test("EGR-6 EGR-7 EGR-8: a container reaches the proxy and nothing else", async () => {
    let workspace: TestWorkspace | undefined;
    let engine: HostEngine | undefined;
    const gateName = `manamurl-${target.runId}-gate`;
    const networkName = `manamurl-net-${target.runId}-gate`;
    try {
      engine = await openEngine(target.engine);
      const outBefore = await engine.inspect("network", OUT_NETWORK);
      if (outBefore.kind !== "success") {
        throw new Error(outBefore.message);
      }
      const outExisted = outBefore.value.found;
      const ensuredOut = await ensureOutNetwork(engine, systemIdSource);
      if (ensuredOut.kind !== "success") {
        throw new Error(ensuredOut.message);
      }
      if (!outExisted) {
        cleanupObjects.push({ kind: "network", name: OUT_NETWORK });
      }

      const createdNetwork = await createNetwork(engine, systemIdSource, {
        name: networkName,
        internal: true,
        labels: (subnet) =>
          networkLabels({
            workspaceId: `ws-${target.runId}`,
            projectId: `proj-${target.runId}`,
            subnet,
          }),
      });
      if (createdNetwork.kind !== "success") {
        throw new Error(createdNetwork.message);
      }
      const network = createdNetwork.value;
      cleanupObjects.push({ kind: "network", name: network.name });

      workspace = await makeTestWorkspace(target, {
        remove: ["--network none"],
        add: ["--network", network.name, "--ip", addressAt(network.subnet, MAIN_OFFSET)],
      });

      cleanupObjects.push({ kind: "container", name: gateName });
      const createdGate = await createGate(engine, {
        name: gateName,
        network: network.name,
        subnet: network.subnet,
        offset: GATE_OFFSET,
        image: workspace.images.workspace,
        rules: { mode: "public" },
        labels: workspaceLabels({
          workspaceId: `ws-${target.runId}`,
          projectId: `proj-${target.runId}`,
          role: "egress",
        }),
      });
      if (createdGate.kind !== "success") {
        throw new Error(createdGate.message);
      }

      const gateAddress = addressAt(network.subnet, GATE_OFFSET);
      const proxied = await workspace.exec([
        "curl",
        "--proxytunnel",
        "--proxy",
        `http://${gateAddress}:3128`,
        "--silent",
        "--show-error",
        "--retry",
        "20",
        "--retry-delay",
        "1",
        "--retry-connrefused",
        "--max-time",
        "20",
        "http://unlisted.test:25/",
      ]);
      expect(`${proxied.stdout}\n${proxied.stderr}`).toContain("403");

      const inspected = await engine.inspect("container", gateName);
      expect(inspected.kind).toBe("success");
      if (inspected.kind === "success" && inspected.value.found) {
        const report = recordOf(inspected.value.item, "the gate report");
        const settings = recordOf(report.NetworkSettings, "the gate network settings");
        const networks = recordOf(settings.Networks, "the gate networks");
        expect(Object.keys(networks).sort()).toEqual([OUT_NETWORK, network.name].sort());
        const outNetwork = recordOf(networks[OUT_NETWORK], "the out network of the gate");
        const outAddress = outNetwork.IPAddress;
        if (typeof outAddress !== "string" || outAddress.length === 0) {
          throw new Error("the gate has no address on manamurl-out");
        }
        const outCurl = await workspace.exec([
          "curl",
          "--noproxy",
          "*",
          "--connect-timeout",
          "5",
          `http://${outAddress}:3128/`,
        ]);
        expect(outCurl.exitCode).toBe(7);
      }

      const audit = await readAuditReport(engine, gateName);
      expect(audit.kind).toBe("success");
      if (audit.kind === "success") {
        for (const check of auditReport("egress", audit.value.report)) {
          expect(check.state).toBe("ok");
        }
      }
    } finally {
      try {
        if (workspace !== undefined) {
          await workspace.cleanup();
        }
      } finally {
        if (engine !== undefined) {
          for (const object of cleanupObjects.splice(0).reverse()) {
            if (object.kind === "container") {
              await engine.change(["rm", "--force", object.name]);
            } else {
              await removeNetwork(engine, object.name);
            }
          }
        }
      }
    }
  });
});
