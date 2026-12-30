import { expect, test } from "bun:test";
import type { GateRules } from "../../shared/gate-rules";
import { failure, success } from "../../shared/outcome";
import { makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { TestClock } from "../../testing/test-clock";
import type { AuditTarget } from "../containers/startup-sequence";
import { workspaceLabels } from "../data-model/object-labels";
import { OUT_NETWORK, workspaceNames } from "../data-model/object-names";
import { GATE_OFFSET, NEW_GATE_OFFSET } from "./gate-container";
import {
  prepareNewGate,
  type ReplacementDeps,
  type ReplacementInput,
  type ReplacementReason,
  switchGates,
} from "./gate-replacement";
import { readGateState } from "./probe-gate";
import { addressAt } from "./workspace-network";

const WORKSPACE_ID = "ws123456";
const PROJECT_ID = "prj123456";
const SUBNET = "10.213.7.16/28";
const IMAGE = "localhost/manamurl-test:workspace";
const OLD_RULES: GateRules = { mode: "allowlist", allow: ["listed.test"] };
const NEW_RULES: GateRules = { mode: "allowlist", allow: ["unlisted.test"] };

async function flush(): Promise<void> {
  for (let index = 0; index < 50; index++) {
    await Promise.resolve();
  }
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let index = 0; index < 1000; index++) {
    if (predicate()) {
      return;
    }
    await Promise.resolve();
  }
  throw new Error("the expected call did not happen");
}

function makeWorkspaceModel(networkName: string) {
  const names = workspaceNames(WORKSPACE_ID);
  const model = makeObjectModel();
  model.objects.push({
    kind: "network",
    name: networkName,
    id: "network-workspace",
    labels: {},
    args: ["network", "create", "--driver", "bridge", "--subnet", SUBNET, networkName],
  });
  model.objects.push({
    kind: "network",
    name: OUT_NETWORK,
    id: "network-out",
    labels: {},
    args: ["network", "create", "--driver", "bridge", "--subnet", "10.213.8.0/28", OUT_NETWORK],
  });
  model.objects.push({
    kind: "container",
    name: names.gate,
    id: "old-gate",
    labels: workspaceLabels({
      workspaceId: WORKSPACE_ID,
      projectId: PROJECT_ID,
      role: "egress",
    }),
    image: IMAGE,
    running: true,
    args: [
      "create",
      "--name",
      names.gate,
      "--network",
      networkName,
      "--ip",
      addressAt(SUBNET, 2),
      "--env",
      `MANAMURL_GATE_RULES=${JSON.stringify(OLD_RULES)}`,
      IMAGE,
    ],
    networks: { [networkName]: addressAt(SUBNET, 2) },
  });
  return { model, names };
}

function inputFor(networkName: string): ReplacementInput {
  return {
    workspaceId: WORKSPACE_ID,
    projectId: PROJECT_ID,
    network: networkName,
    subnet: SUBNET,
    image: IMAGE,
    newRules: NEW_RULES,
    oldRules: OLD_RULES,
  };
}

test("EGR-49 EGR-50: the old gate stays until the new gate is ready", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;
  const { model, names } = makeWorkspaceModel(networkName);
  let gateChecks = 0;
  const engine = makeRecordingEngine((call) => {
    if (call.method === "run" && call.args.includes("gate-check")) {
      gateChecks += 1;
      if (gateChecks <= 2) {
        return success({ exitCode: 1, stdout: "no answer in 2 seconds", stderr: "" });
      }
    }
    return model.answer(call);
  });
  const clock = new TestClock(0);
  const pending = prepareNewGate(
    {
      engine,
      clock,
      audit: async () => success(true),
    },
    inputFor(networkName),
  );

  await waitFor(() => gateChecks >= 1);
  await flush();
  clock.advance(500);
  await waitFor(() => gateChecks >= 2);
  await flush();
  clock.advance(500);
  const result = await pending;
  expect(result).toEqual(success(true));

  const state = await readGateState(engine, names.newGate, networkName);
  expect(state.kind).toBe("success");
  if (state.kind === "success" && state.value.found) {
    expect(state.value.item.address).toBe(addressAt(SUBNET, NEW_GATE_OFFSET));
    expect(state.value.item.rules).toBe(JSON.stringify(NEW_RULES));
  } else {
    throw new Error("the new gate is not found");
  }
  expect(engine.calls.some((call) => call.args.includes(names.gate))).toBe(false);
});

test("EGR-51 EGR-52: the old gate goes only after the answer at offset 2", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;
  const { model, names } = makeWorkspaceModel(networkName);
  let offsetTwoChecks = 0;
  const engine = makeRecordingEngine((call) => {
    if (
      call.method === "run" &&
      call.args.includes("gate-check") &&
      call.args.includes(addressAt(SUBNET, GATE_OFFSET))
    ) {
      offsetTwoChecks += 1;
      if (offsetTwoChecks <= 2) {
        return success({ exitCode: 1, stdout: "no answer in 2 seconds", stderr: "" });
      }
    }
    return model.answer(call);
  });
  const clock = new TestClock(0);
  const deps: ReplacementDeps = {
    engine,
    clock,
    audit: async () => success(true),
  };
  const input = inputFor(networkName);

  const prepared = await prepareNewGate(deps, input);
  expect(prepared).toEqual(success(true));

  const start = engine.calls.length;
  const pending = switchGates(deps, input);
  await waitFor(() => offsetTwoChecks >= 1);
  await flush();
  expect(
    engine.calls.slice(start).some((call) => call.method === "change" && call.args[0] === "rm"),
  ).toBe(false);
  clock.advance(500);
  await waitFor(() => offsetTwoChecks >= 2);
  await flush();
  expect(
    engine.calls.slice(start).some((call) => call.method === "change" && call.args[0] === "rm"),
  ).toBe(false);
  clock.advance(500);
  const result = await pending;
  expect(result).toEqual(success(true));

  const changes = engine.calls
    .slice(start)
    .filter((call) => call.method === "change")
    .map((call) => call.args);
  expect(changes).toEqual([
    ["network", "disconnect", networkName, names.gate],
    ["network", "disconnect", networkName, names.newGate],
    ["network", "connect", "--ip", addressAt(SUBNET, GATE_OFFSET), networkName, names.newGate],
    ["stop", "--time", "2", names.gate],
    ["rm", names.gate],
    ["rename", names.newGate, names.gate],
  ]);

  const containers = model.objects.filter((object) => object.kind === "container");
  expect(containers.map((container) => container.name)).toEqual([names.gate]);
  const gate = containers[0];
  expect(gate?.networks?.[networkName]).toBe(addressAt(SUBNET, GATE_OFFSET));
  const state = await readGateState(engine, names.gate, networkName);
  expect(state.kind).toBe("success");
  if (state.kind === "success") {
    expect(state.value.found).toBe(true);
    if (state.value.found) {
      expect(state.value.item.address).toBe(addressAt(SUBNET, GATE_OFFSET));
      expect(state.value.item.rules).toBe(JSON.stringify(NEW_RULES));
    }
  }

  {
    const other = makeWorkspaceModel(networkName);
    const oldGate = other.model.objects.find(
      (object) => object.kind === "container" && object.name === other.names.gate,
    );
    if (oldGate === undefined) {
      throw new Error("the old gate is missing");
    }
    oldGate.labels = { ...oldGate.labels, "manamurl.workspace": "wsother1" };
    const otherEngine = makeRecordingEngine(other.model.answer);
    const otherDeps: ReplacementDeps = {
      engine: otherEngine,
      clock: new TestClock(0),
      audit: async () => success(true),
    };
    const differentOld = await switchGates(otherDeps, inputFor(networkName));
    expect(differentOld.kind).toBe("failure");
    if (differentOld.kind === "failure") {
      expect(differentOld.reason).toBe("name_in_use");
      expect(differentOld.message).toBe(
        `${other.names.gate}: a container with this name belongs to a different workspace`,
      );
    }
    expect(otherEngine.calls.some((call) => call.method === "change")).toBe(false);
  }

  {
    const other = makeWorkspaceModel(networkName);
    const otherEngine = makeRecordingEngine(other.model.answer);
    const otherDeps: ReplacementDeps = {
      engine: otherEngine,
      clock: new TestClock(0),
      audit: async () => success(true),
    };
    const otherInput = inputFor(networkName);
    expect(await prepareNewGate(otherDeps, otherInput)).toEqual(success(true));
    const newGate = other.model.objects.find(
      (object) => object.kind === "container" && object.name === other.names.newGate,
    );
    if (newGate === undefined) {
      throw new Error("the new gate is missing");
    }
    newGate.labels = { ...newGate.labels, "manamurl.workspace": "wsother1" };
    const start = otherEngine.calls.length;
    const differentNew = await switchGates(otherDeps, otherInput);
    expect(differentNew.kind).toBe("failure");
    if (differentNew.kind === "failure") {
      expect(differentNew.reason).toBe("name_in_use");
      expect(differentNew.message).toBe(
        `${other.names.newGate}: a container with this name belongs to a different workspace`,
      );
    }
    expect(otherEngine.calls.slice(start).some((call) => call.method === "change")).toBe(false);
    expect(
      other.model.objects.some(
        (object) => object.kind === "container" && object.name === other.names.gate,
      ),
    ).toBe(true);
  }
});

test("EGR-50: a new gate that fails its audit does not become ready", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;
  const names = workspaceNames(WORKSPACE_ID);
  const { model } = makeWorkspaceModel(networkName);
  const engine = makeRecordingEngine(model.answer);
  let audited: AuditTarget[] | undefined;
  const result: Awaited<ReturnType<typeof prepareNewGate>> = await prepareNewGate(
    {
      engine,
      clock: new TestClock(0),
      audit: async (targets) => {
        audited = targets;
        return failure("audit_failed", "the audit failed");
      },
    },
    inputFor(networkName),
  );
  const expectedReason: ReplacementReason = "audit_failed";
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe(expectedReason);
  }
  expect(audited).toEqual([{ name: names.newGate, role: "egress" }]);
  expect(
    engine.calls.some((call) => call.method === "run" && call.args.includes("gate-check")),
  ).toBe(false);
  expect(engine.calls.some((call) => call.args.includes(names.gate))).toBe(false);
});
