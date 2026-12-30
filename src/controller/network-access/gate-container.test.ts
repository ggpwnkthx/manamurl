import { expect, test } from "bun:test";
import { failure, unknown } from "../../shared/outcome";
import { makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { OUT_NETWORK } from "../data-model/object-names";
import { createGate, GATE_OFFSET, MAIN_OFFSET, NEW_GATE_OFFSET } from "./gate-container";
import { addressAt } from "./workspace-network";

const SUBNET = "10.213.7.16/28";
const IMAGE = "localhost/manamurl-test:workspace";

function modelWithOut() {
  const model = makeObjectModel();
  model.objects.push({
    kind: "network",
    name: OUT_NETWORK,
    id: "network-out",
    labels: {},
    args: ["network", "create", "--driver", "bridge", "--subnet", "10.213.8.0/28", OUT_NETWORK],
  });
  return model;
}

function gateInput(name: string) {
  return {
    name,
    network: "workspace-net",
    subnet: SUBNET,
    offset: GATE_OFFSET,
    image: IMAGE,
    rules: { mode: "public" as const },
    labels: {},
  };
}

test("EGR-7: the gate has its two networks before it starts", async () => {
  const model = modelWithOut();
  const engine = makeRecordingEngine(model.answer);
  const result = await createGate(engine, gateInput("g"));
  expect(result.kind).toBe("success");
  const changes = engine.calls.filter((call) => call.method === "change");
  expect(changes).toHaveLength(3);
  expect(changes[0]?.args[0]).toBe("create");
  expect(changes[1]?.args).toEqual(["network", "connect", OUT_NETWORK, "g"]);
  expect(changes[2]?.args).toEqual(["start", "g"]);

  for (const faultResult of [failure("refused", "x"), unknown("timeout", "x")]) {
    const faultedModel = modelWithOut();
    faultedModel.fault("network connect", faultResult);
    const faultedEngine = makeRecordingEngine(faultedModel.answer);
    const faultedResult = await createGate(faultedEngine, gateInput("g"));
    expect(faultedResult.kind).toBe(faultResult.kind);
    expect(faultedEngine.calls.some((call) => call.args[0] === "start")).toBe(false);
  }
});

test("EGR-6: the gate and the main container have their offsets", async () => {
  expect(addressAt(SUBNET, GATE_OFFSET)).toBe("10.213.7.18");
  expect(addressAt(SUBNET, MAIN_OFFSET)).toBe("10.213.7.19");
  expect(addressAt(SUBNET, NEW_GATE_OFFSET)).toBe("10.213.7.20");

  const model = modelWithOut();
  const engine = makeRecordingEngine(model.answer);
  const result = await createGate(engine, gateInput("g"));
  expect(result.kind).toBe("success");
  const create = engine.calls.find((call) => call.method === "change" && call.args[0] === "create");
  expect(create).toBeDefined();
  const args = create?.args ?? [];
  const ipAt = args.indexOf("--ip");
  expect(args[ipAt + 1]).toBe("10.213.7.18");
});
