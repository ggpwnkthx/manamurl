import { expect, test } from "bun:test";
import { workspaceLabels } from "../../src/controller/data-model/object-labels";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { checkRoute, repairGate } from "../../src/controller/network-access/network-fault";
import { addressAt } from "../../src/controller/network-access/workspace-network";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { success } from "../../src/shared/outcome";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function labelOf(item: unknown, key: string): string | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const record = item as Record<string, unknown>;
  const candidates: unknown[] = [record.labels, record.Labels];
  const config = record.Config;
  if (typeof config === "object" && config !== null && !Array.isArray(config)) {
    const configRecord = config as Record<string, unknown>;
    candidates.push(configRecord.Labels, configRecord.labels);
  }
  for (const candidate of candidates) {
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      continue;
    }
    const value = (candidate as Record<string, unknown>)[key];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

async function subnetOf(workspace: TestWorkspace): Promise<string> {
  const names = workspaceNames(workspace.id);
  const inspected = await workspace.engine.inspect("network", names.network);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      throw new Error(inspected.message);
    case "success": {
      if (!inspected.value.found) {
        throw new Error(`the network ${names.network} does not exist`);
      }
      const subnet = labelOf(inspected.value.item, "manamurl.subnet");
      if (subnet === undefined) {
        throw new Error(`the network ${names.network} has no subnet label`);
      }
      return subnet;
    }
    default:
      return assertNever(inspected);
  }
}

async function removeNewGate(workspace: TestWorkspace, name: string): Promise<void> {
  const inspected = await workspace.engine.inspect("container", name);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      throw new Error(inspected.message);
    case "success": {
      if (
        inspected.value.found &&
        labelOf(inspected.value.item, "manamurl.workspace") === workspace.id
      ) {
        const removed = await workspace.engine.change(["rm", "--force", name]);
        switch (removed.kind) {
          case "success":
            break;
          case "failure":
            if (removed.reason !== "absent") {
              throw new Error(removed.message);
            }
            break;
          case "unknown":
            throw new Error(removed.message);
          default:
            return assertNever(removed);
        }
      }
      break;
    }
    default:
      return assertNever(inspected);
  }
}

forEachTarget("network fault", (target) => {
  test("EGR-44: a stopped gate gives a fault and its start ends it", async () => {
    const projectId = `${target.runId}aaaa`;
    let workspace: TestWorkspace | undefined;
    try {
      workspace = await makeTestWorkspace(target, { projectId });
      const ready = workspace;
      const names = workspaceNames(ready.id);
      const subnet = await subnetOf(ready);
      const gateAddress = addressAt(subnet, 2);
      const routeInput = { gate: names.gate, network: names.network, address: gateAddress };

      const stopped = await ready.engine.change(["stop", names.gate]);
      expect(stopped.kind).toBe("success");

      const fault = await checkRoute(ready.engine, routeInput);
      expect(fault).toEqual(success({ fault: true, cause: "the gate does not run" }));

      const inspected = await ready.engine.inspect("container", ready.name);
      expect(inspected.kind).toBe("success");
      if (inspected.kind !== "success" || !inspected.value.found) {
        throw new Error(`the main container ${ready.name} is not found`);
      }
      const report = inspected.value.item;
      if (typeof report !== "object" || report === null || Array.isArray(report)) {
        throw new Error(`the main container ${ready.name} has no readable report`);
      }
      const state = (report as Record<string, unknown>).State;
      if (typeof state !== "object" || state === null || Array.isArray(state)) {
        throw new Error(`the main container ${ready.name} has no readable state`);
      }
      expect((state as Record<string, unknown>).Running).toBe(true);

      const repaired = await repairGate(ready.engine, {
        name: names.gate,
        network: names.network,
        subnet,
        offset: 2,
        image: ready.images.helper,
        rules: { mode: "public" },
        labels: workspaceLabels({ workspaceId: ready.id, projectId, role: "egress" }),
      });
      expect(repaired).toEqual(success(true));

      const deadline = systemClock.now() + 10_000;
      let route = await checkRoute(ready.engine, routeInput);
      while (
        systemClock.now() < deadline &&
        !(route.kind === "success" && route.value.fault === false)
      ) {
        await new Promise<void>((resolve) => {
          systemClock.after(250, () => resolve());
        });
        route = await checkRoute(ready.engine, routeInput);
      }
      expect(route).toEqual(success({ fault: false }));

      const refused = await ready.exec([
        "curl",
        "--silent",
        "--show-error",
        "--max-time",
        "20",
        "--proxytunnel",
        "--output",
        "/dev/null",
        "--write-out",
        "%{http_connect}",
        "http://169.254.169.254:80/",
      ]);
      expect(refused.stdout.trim()).toBe("403");
    } finally {
      if (workspace !== undefined) {
        const names = workspaceNames(workspace.id);
        try {
          await removeNewGate(workspace, names.newGate);
        } finally {
          await workspace.cleanup();
        }
      }
    }
  });
});
