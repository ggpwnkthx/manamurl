import { expect, test } from "bun:test";
import { systemIdSource } from "../../shared/id-source";
import { failure, unknown } from "../../shared/outcome";
import { type ModelObject, makeObjectModel } from "../../testing/object-model";
import { RecordingEngine } from "../../testing/recording-engine";
import { workspaceNames } from "../data-model/object-names";
import { GATE_OFFSET, MAIN_OFFSET } from "./gate-container";
import { ensureWorkspaceAccess, proxyVariables } from "./workspace-access";
import { addressAt } from "./workspace-network";

test("EGR-10 EGR-11: the variables name the gate or are absent", () => {
  expect(proxyVariables("10.213.7.18")).toEqual({
    HTTP_PROXY: "http://10.213.7.18:3128",
    HTTPS_PROXY: "http://10.213.7.18:3128",
    http_proxy: "http://10.213.7.18:3128",
    https_proxy: "http://10.213.7.18:3128",
    NO_PROXY: "localhost,127.0.0.1,::1",
    no_proxy: "localhost,127.0.0.1,::1",
  });
  expect(proxyVariables(undefined)).toEqual({});
});

test("EGR-7 EGR-11: each mode makes its objects", async () => {
  const id = "wsabc123";
  const names = workspaceNames(id);

  for (const mode of ["public", "allowlist"] as const) {
    const model = makeObjectModel();
    const engine = new RecordingEngine(model.answer);
    const rules =
      mode === "public" ? { mode: "public" as const } : { mode: "allowlist" as const, allow: [] };
    const result = await ensureWorkspaceAccess(engine, systemIdSource, {
      workspaceId: id,
      projectId: "prjabc123",
      helperImage: "manamurl-helper",
      network: { mode, rules },
    });
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      continue;
    }
    const access = result.value;
    expect(access.network).toEqual({
      kind: "network",
      name: names.network,
      address: addressAt(access.subnet, MAIN_OFFSET),
    });
    expect(access.gate?.role).toBe("egress");
    expect(access.gate?.name).toBe(names.gate);
    expect(access.variables).toEqual(proxyVariables(addressAt(access.subnet, GATE_OFFSET)));

    const changes = engine.calls
      .filter((call) => call.method === "change")
      .map((call) => call.args.join(" "));
    expect(changes).toHaveLength(5);
    expect(changes[0]).toContain("network create");
    expect(changes[0]).toContain(names.network);
    expect(changes[0]).toContain("--internal");
    expect(changes[1]).toContain("network create");
    expect(changes[1]).toContain("manamurl-out");
    expect(changes[2]).toContain("create");
    expect(changes[2]).toContain(`--name ${names.gate}`);
    expect(changes[3]).toBe(`network connect manamurl-out ${names.gate}`);
    expect(changes[4]).toBe(`start ${names.gate}`);
  }

  const model = makeObjectModel();
  const engine = new RecordingEngine(model.answer);
  const result = await ensureWorkspaceAccess(engine, systemIdSource, {
    workspaceId: id,
    projectId: "prjabc123",
    helperImage: "manamurl-helper",
    network: { mode: "open" },
  });
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    const access = result.value;
    expect(access.network).toEqual({
      kind: "network",
      name: names.network,
      address: addressAt(access.subnet, MAIN_OFFSET),
    });
    expect(access.gate).toBeUndefined();
    expect(access.variables).toEqual({});
  }
  const changes = engine.calls
    .filter((call) => call.method === "change")
    .map((call) => call.args.join(" "));
  expect(changes).toHaveLength(1);
  expect(changes[0]).toContain("network create");
  expect(changes[0]).toContain(names.network);
  expect(changes[0]).not.toContain("--internal");
  expect(changes[0]).not.toContain("manamurl-out");
});

test("EGR-7: a step without success ends the function", async () => {
  const id = "wsabc123";
  const names = workspaceNames(id);
  const matches = [
    "--internal",
    "manamurl.role=egress --label manamurl.subnet=",
    `--name ${names.gate}`,
    "network connect",
    "start ",
  ];
  const faults = [
    { label: "failure", result: failure("refused", "refused") },
    { label: "unknown", result: unknown("no_answer", "no answer") },
  ] as const;

  for (const [index, match] of matches.entries()) {
    for (const fault of faults) {
      const model = makeObjectModel();
      model.fault(match, fault.result);
      let notKnown = false;
      const engine = new RecordingEngine((call) => {
        if (notKnown && call.method === "inspect") {
          return unknown("no_answer", "no answer");
        }
        const answer = model.answer(call);
        if (answer.kind === "unknown") {
          notKnown = true;
        }
        return answer;
      });
      const result = await ensureWorkspaceAccess(engine, systemIdSource, {
        workspaceId: id,
        projectId: "prjabc123",
        helperImage: "manamurl-helper",
        network: { mode: "public", rules: { mode: "public" } },
      });
      expect(result.kind).toBe(fault.label);
      const changes = engine.calls.filter((call) => call.method === "change");
      expect(changes).toHaveLength(index + 1);
    }
  }

  const model = makeObjectModel();
  const gate: ModelObject = {
    kind: "container",
    name: names.gate,
    id: "container-1",
    labels: { "manamurl.workspace": "otherws123" },
    args: [],
    running: true,
  };
  model.objects.push(gate);
  const engine = new RecordingEngine(model.answer);
  const result = await ensureWorkspaceAccess(engine, systemIdSource, {
    workspaceId: id,
    projectId: "prjabc123",
    helperImage: "manamurl-helper",
    network: { mode: "public", rules: { mode: "public" } },
  });
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("name_in_use");
  }
  expect(engine.calls.some((call) => call.args.includes("rm"))).toBe(false);

  const unlabeledGateModel = makeObjectModel();
  unlabeledGateModel.objects.push({
    kind: "container",
    name: names.gate,
    id: "container-2",
    labels: {},
    args: [],
    running: true,
  });
  const unlabeledGateEngine = new RecordingEngine(unlabeledGateModel.answer);
  const unlabeledGateResult = await ensureWorkspaceAccess(unlabeledGateEngine, systemIdSource, {
    workspaceId: id,
    projectId: "prjabc123",
    helperImage: "manamurl-helper",
    network: { mode: "public", rules: { mode: "public" } },
  });
  expect(unlabeledGateResult.kind).toBe("failure");
  if (unlabeledGateResult.kind === "failure") {
    expect(unlabeledGateResult.reason).toBe("name_in_use");
  }
  expect(unlabeledGateEngine.calls.some((call) => call.args.includes("stop"))).toBe(false);
  expect(unlabeledGateEngine.calls.some((call) => call.args.includes("rm"))).toBe(false);

  const unlabeledNetworkModel = makeObjectModel();
  unlabeledNetworkModel.objects.push({
    kind: "network",
    name: names.network,
    id: "network-1",
    labels: {},
    args: [],
  });
  const unlabeledNetworkEngine = new RecordingEngine(unlabeledNetworkModel.answer);
  const unlabeledNetworkResult = await ensureWorkspaceAccess(
    unlabeledNetworkEngine,
    systemIdSource,
    {
      workspaceId: id,
      projectId: "prjabc123",
      helperImage: "manamurl-helper",
      network: { mode: "public", rules: { mode: "public" } },
    },
  );
  expect(unlabeledNetworkResult.kind).toBe("failure");
  if (unlabeledNetworkResult.kind === "failure") {
    expect(unlabeledNetworkResult.reason).toBe("name_in_use");
  }
  expect(
    unlabeledNetworkEngine.calls.some(
      (call) => call.args[0] === "network" && call.args[1] === "rm",
    ),
  ).toBe(false);

  const otherNetworkModel = makeObjectModel();
  otherNetworkModel.objects.push({
    kind: "network",
    name: names.network,
    id: "network-2",
    labels: { "manamurl.workspace": "otherws123" },
    args: [],
  });
  const otherNetworkEngine = new RecordingEngine(otherNetworkModel.answer);
  const otherNetworkResult = await ensureWorkspaceAccess(otherNetworkEngine, systemIdSource, {
    workspaceId: id,
    projectId: "prjabc123",
    helperImage: "manamurl-helper",
    network: { mode: "public", rules: { mode: "public" } },
  });
  expect(otherNetworkResult.kind).toBe("failure");
  if (otherNetworkResult.kind === "failure") {
    expect(otherNetworkResult.reason).toBe("name_in_use");
  }
});
