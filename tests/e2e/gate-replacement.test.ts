import { afterAll, beforeAll, expect, test } from "bun:test";
import { createAudit } from "../../src/controller/containers/audit";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import {
  prepareNewGate,
  type ReplacementInput,
} from "../../src/controller/network-access/gate-replacement";
import { readGateState } from "../../src/controller/network-access/probe-gate";
import { addressAt } from "../../src/controller/network-access/workspace-network";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import type { GateRules } from "../../src/shared/gate-rules";
import { failure, success } from "../../src/shared/outcome";
import { forEachTarget } from "../../src/testing/e2e-target";
import { startTestDestination, type TestDestination } from "../../src/testing/test-destination";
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

function stateOf(result: Awaited<ReturnType<typeof readGateState>>): {
  running: boolean;
  address: string | undefined;
  rules: string | undefined;
} {
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  if (!result.value.found) {
    throw new Error("the gate is absent");
  }
  return result.value.item;
}

async function removeNewGate(workspace: TestWorkspace, name: string): Promise<void> {
  const removed = await workspace.engine.change(["rm", "--force", name]);
  switch (removed.kind) {
    case "success":
      return;
    case "failure":
      if (removed.reason === "absent") {
        return;
      }
      throw new Error(removed.message);
    case "unknown":
      throw new Error(removed.message);
    default:
      return assertNever(removed);
  }
}

forEachTarget("gate replacement", (target) => {
  let destination: TestDestination | undefined;
  let workspace: TestWorkspace | undefined;
  let workspaceSubnet = "";
  let workspaceProjectId = "";
  let targetEngine: EngineAccess | undefined;

  beforeAll(async () => {
    targetEngine = target.engine;
    workspaceProjectId = `${target.runId}aaaa`;
    destination = await startTestDestination(target);
    workspace = await makeTestWorkspace(target, {
      projectId: workspaceProjectId,
      network: { mode: "allowlist", rules: { mode: "allowlist", allow: ["listed.test"] } },
    });
    await destination.attach(workspaceNames(workspace.id).gate);
    workspaceSubnet = await subnetOf(workspace);
  });

  afterAll(async () => {
    const current = workspace;
    try {
      if (current !== undefined) {
        const names = workspaceNames(current.id);
        const inspected = await current.engine.inspect("container", names.newGate);
        switch (inspected.kind) {
          case "failure":
          case "unknown":
            throw new Error(inspected.message);
          case "success": {
            if (
              inspected.value.found &&
              labelOf(inspected.value.item, "manamurl.workspace") === current.id
            ) {
              await removeNewGate(current, names.newGate);
            }
            break;
          }
          default:
            return assertNever(inspected);
        }
        await current.cleanup();
      }
    } finally {
      if (destination !== undefined) {
        await destination.cleanup();
      }
    }
  });

  test("EGR-49: the two gates run at offset 4 and offset 2", async () => {
    if (
      destination === undefined ||
      workspace === undefined ||
      targetEngine === undefined ||
      workspaceSubnet === ""
    ) {
      throw new Error("the shared destination and workspace are not ready");
    }
    const readyDestination: TestDestination = destination;
    const readyWorkspace: TestWorkspace = workspace;
    const names = workspaceNames(readyWorkspace.id);
    const oldRules: GateRules = { mode: "allowlist", allow: ["listed.test"] };
    const newRules: GateRules = { mode: "allowlist", allow: ["unlisted.test"] };
    const input: ReplacementInput = {
      workspaceId: readyWorkspace.id,
      projectId: workspaceProjectId,
      network: names.network,
      subnet: workspaceSubnet,
      image: readyWorkspace.images.workspace,
      newRules,
      oldRules,
    };
    const realAudit = createAudit({
      engine: readyWorkspace.engine,
      kernelReport: async () => failure("refused", "not used"),
      clock: systemClock,
      record: async () => success(true),
      requireWorkspace: false,
    });

    let running = true;
    const answers: string[] = [];
    const poller = (async () => {
      while (running) {
        const answer = await readyWorkspace.exec([
          "curl",
          "--silent",
          "--show-error",
          "--max-time",
          "20",
          "http://listed.test/",
        ]);
        answers.push(answer.stdout);
        if (!running) {
          break;
        }
        await new Promise<void>((resolve) => {
          systemClock.after(1000, () => resolve());
        });
      }
    })();

    try {
      const result = await prepareNewGate(
        {
          engine: readyWorkspace.engine,
          clock: systemClock,
          audit: async (targets) => {
            for (const entry of targets) {
              await readyDestination.attach(entry.name);
            }
            return await realAudit(targets);
          },
        },
        input,
      );
      expect(result).toEqual(success(true));
      running = false;
      await poller;
      expect(answers.length).toBeGreaterThanOrEqual(1);
      for (const answer of answers) {
        expect(answer).toContain("destination 80");
      }

      const oldState = stateOf(
        await readGateState(readyWorkspace.engine, names.gate, names.network),
      );
      const newState = stateOf(
        await readGateState(readyWorkspace.engine, names.newGate, names.network),
      );
      expect(oldState.address).toBe(addressAt(workspaceSubnet, 2));
      expect(newState.address).toBe(addressAt(workspaceSubnet, 4));

      const refused = await readyWorkspace.exec([
        "curl",
        "--silent",
        "--show-error",
        "--max-time",
        "20",
        "--output",
        "/dev/null",
        "--write-out",
        "%{http_code}",
        "http://unlisted.test/",
      ]);
      expect(refused.stdout.trim()).toBe("403");
    } finally {
      running = false;
      try {
        await poller;
      } finally {
        await removeNewGate(readyWorkspace, names.newGate);
      }
    }
  });
});
