import { expect, test } from "bun:test";
import type { GateRules } from "../../shared/gate-rules";
import { failure, success, unknown } from "../../shared/outcome";
import { makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { TestClock } from "../../testing/test-clock";
import type { AuditTarget } from "../containers/startup-sequence";
import { workspaceLabels } from "../data-model/object-labels";
import { OUT_NETWORK, workspaceNames } from "../data-model/object-names";
import { GATE_OFFSET, NEW_GATE_OFFSET } from "./gate-container";
import {
  type GateNotice,
  prepareNewGate,
  type ReplacementDeps,
  type ReplacementInput,
  type ReplacementReason,
  replaceGate,
  rollBack,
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
      notify: async () => success(true),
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
    notify: async () => success(true),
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
      notify: async () => success(true),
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
      notify: async () => success(true),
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
      notify: async () => success(true),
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

function callText(call: { method: string; args: string[] }): string {
  if (call.method === "inspect") {
    return ["inspect", ...call.args].join(" ");
  }
  return call.args.join(" ");
}

async function callsUntilOffsetTwoProbe(networkName: string): Promise<string[]> {
  const { model } = makeWorkspaceModel(networkName);
  const engine = makeRecordingEngine(model.answer);
  const result = await replaceGate(
    {
      engine,
      clock: new TestClock(0),
      audit: async () => success(true),
      notify: async () => success(true),
    },
    inputFor(networkName),
  );
  expect(result).toEqual(success(true));
  const address = addressAt(SUBNET, GATE_OFFSET);
  const probeIndex = engine.calls.findIndex(
    (call) =>
      call.method === "run" && call.args.includes("gate-check") && call.args.includes(address),
  );
  expect(probeIndex).toBeGreaterThanOrEqual(0);
  return engine.calls.slice(0, probeIndex + 1).map(callText);
}

async function assertOldGateOnly(
  model: ReturnType<typeof makeWorkspaceModel>["model"],
  names: ReturnType<typeof workspaceNames>,
  networkName: string,
  engine: ReturnType<typeof makeRecordingEngine>,
): Promise<void> {
  const containers = model.objects.filter((object) => object.kind === "container");
  expect(containers.map((container) => container.name)).toEqual([names.gate]);
  const gate = containers[0];
  expect(gate?.running).toBe(true);
  expect(gate?.networks?.[networkName]).toBe(addressAt(SUBNET, GATE_OFFSET));
  const state = await readGateState(engine, names.gate, networkName);
  expect(state.kind).toBe("success");
  if (state.kind === "success") {
    expect(state.value.found).toBe(true);
    if (state.value.found) {
      expect(state.value.item.address).toBe(addressAt(SUBNET, GATE_OFFSET));
      expect(state.value.item.rules).toBe(JSON.stringify(OLD_RULES));
    }
  }
  const newState = await readGateState(engine, names.newGate, networkName);
  expect(newState.kind).toBe("success");
  if (newState.kind === "success") {
    expect(newState.value.found).toBe(false);
  }
}

test("EGR-53 EGR-54 EGR-57: a failure of each step gives the old gate back", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;
  const calls = await callsUntilOffsetTwoProbe(networkName);
  expect(calls.length).toBeGreaterThan(0);
  for (const text of calls) {
    const { model, names } = makeWorkspaceModel(networkName);
    const engine = makeRecordingEngine(model.answer);
    model.fault(text, failure("refused", "x"), 1);
    const result = await replaceGate(
      {
        engine,
        clock: new TestClock(0),
        audit: async () => success(true),
        notify: async () => success(true),
      },
      inputFor(networkName),
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("refused");
    }
    await assertOldGateOnly(model, names, networkName, engine);
  }
});

test("EGR-53: more than 30 seconds stop the replacement", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;
  const { model, names } = makeWorkspaceModel(networkName);
  const engine = makeRecordingEngine((call) => {
    if (
      call.method === "run" &&
      call.args.includes("gate-check") &&
      call.args[1] === names.newGate
    ) {
      return success({ exitCode: 1, stdout: "no answer", stderr: "" });
    }
    return model.answer(call);
  });
  const clock = new TestClock(0);
  const notices: GateNotice[] = [];
  let settled = false;
  const pending = replaceGate(
    {
      engine,
      clock,
      audit: async () => success(true),
      notify: async (notice) => {
        notices.push(notice);
        return success(true);
      },
    },
    inputFor(networkName),
  ).then((result) => {
    settled = true;
    return result;
  });

  await flush();
  expect(settled).toBe(false);
  clock.advance(29999);
  await flush();
  expect(settled).toBe(false);
  clock.advance(1);
  const result = await pending;
  expect(result).toEqual(failure("time_limit", "the replacement needs more than 30 seconds"));
  await assertOldGateOnly(model, names, networkName, engine);
  expect(notices).toHaveLength(1);
  expect(notices[0]).toEqual({
    workspaceId: WORKSPACE_ID,
    cause: "the replacement needs more than 30 seconds",
    rulesInEffect: OLD_RULES,
  });
});

test("EGR-43: the person gets one notice", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;
  const calls = await callsUntilOffsetTwoProbe(networkName);
  for (const text of calls) {
    const { model } = makeWorkspaceModel(networkName);
    const engine = makeRecordingEngine(model.answer);
    const notices: GateNotice[] = [];
    model.fault(text, failure("refused", "x"), 1);
    const result = await replaceGate(
      {
        engine,
        clock: new TestClock(0),
        audit: async () => success(true),
        notify: async (notice) => {
          notices.push(notice);
          return success(true);
        },
      },
      inputFor(networkName),
    );
    expect(result.kind).toBe("failure");
    expect(notices).toHaveLength(1);
    expect(notices[0]).toEqual({
      workspaceId: WORKSPACE_ID,
      cause: "x",
      rulesInEffect: OLD_RULES,
    });
  }

  {
    const { model } = makeWorkspaceModel(networkName);
    const engine = makeRecordingEngine(model.answer);
    let notified = 0;
    const result = await replaceGate(
      {
        engine,
        clock: new TestClock(0),
        audit: async () => success(true),
        notify: async () => {
          notified += 1;
          return success(true);
        },
      },
      inputFor(networkName),
    );
    expect(result).toEqual(success(true));
    expect(notified).toBe(0);
  }

  {
    const { model, names } = makeWorkspaceModel(networkName);
    const engine = makeRecordingEngine(model.answer);
    model.fault(`rename ${names.newGate} ${names.gate}`, failure("refused", "x"), 1);
    let notified = 0;
    const result = await replaceGate(
      {
        engine,
        clock: new TestClock(0),
        audit: async () => success(true),
        notify: async () => {
          notified += 1;
          return success(true);
        },
      },
      inputFor(networkName),
    );
    expect(result).toEqual(success(true));
    expect(notified).toBe(0);
  }

  {
    const { model, names } = makeWorkspaceModel(networkName);
    model.fault("gate-check", failure("refused", "x"), 1);
    const engine = makeRecordingEngine((call) => {
      if (
        call.method === "run" &&
        call.args.includes("gate-check") &&
        call.args[1] === names.gate
      ) {
        return success({ exitCode: 1, stdout: "no answer", stderr: "" });
      }
      return model.answer(call);
    });
    const clock = new TestClock(0);
    const notices: GateNotice[] = [];
    let settled = false;
    const pending = replaceGate(
      {
        engine,
        clock,
        audit: async () => success(true),
        notify: async (notice) => {
          notices.push(notice);
          return success(true);
        },
      },
      inputFor(networkName),
    ).then((result) => {
      settled = true;
      return result;
    });
    await flush();
    let guard = 0;
    while (!settled && guard < 200) {
      clock.advance(500);
      await flush();
      guard += 1;
    }
    const result = await pending;
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("refused");
    }
    expect(notices).toHaveLength(1);
    expect(notices[0]).toEqual({
      workspaceId: WORKSPACE_ID,
      cause: "x",
      rulesInEffect: undefined,
    });
    const newState = await readGateState(engine, names.newGate, networkName);
    expect(newState.kind).toBe("success");
    if (newState.kind === "success") {
      expect(newState.value.found).toBe(true);
    }
  }

  {
    const { model, names } = makeWorkspaceModel(networkName);
    const oldGate = model.objects.find(
      (object) => object.kind === "container" && object.name === names.gate,
    );
    if (oldGate === undefined) {
      throw new Error("the old gate is missing");
    }
    oldGate.labels = { ...oldGate.labels, "manamurl.workspace": "wsother1" };
    const engine = makeRecordingEngine(model.answer);
    const result = await rollBack(
      {
        engine,
        clock: new TestClock(0),
        audit: async () => success(true),
        notify: async () => success(true),
      },
      inputFor(networkName),
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("name_in_use");
      expect(result.message).toBe(
        `${names.gate}: a container with this name belongs to a different workspace`,
      );
    }
    expect(engine.calls.some((call) => call.method === "change")).toBe(false);
  }

  {
    const { model, names } = makeWorkspaceModel(networkName);
    model.objects.push({
      kind: "container",
      name: names.newGate,
      id: "new-gate",
      labels: {
        ...workspaceLabels({
          workspaceId: "wsother1",
          projectId: PROJECT_ID,
          role: "egress",
        }),
      },
      image: IMAGE,
      running: true,
      args: [
        "create",
        "--name",
        names.newGate,
        "--network",
        networkName,
        "--ip",
        addressAt(SUBNET, GATE_OFFSET),
        "--env",
        `MANAMURL_GATE_RULES=${JSON.stringify(NEW_RULES)}`,
        IMAGE,
      ],
      networks: { [networkName]: addressAt(SUBNET, GATE_OFFSET) },
    });
    const engine = makeRecordingEngine(model.answer);
    const result = await rollBack(
      {
        engine,
        clock: new TestClock(0),
        audit: async () => success(true),
        notify: async () => success(true),
      },
      inputFor(networkName),
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("name_in_use");
      expect(result.message).toBe(
        `${names.newGate}: a container with this name belongs to a different workspace`,
      );
    }
    expect(engine.calls.some((call) => call.method === "change")).toBe(false);
    const containers = model.objects.filter((object) => object.kind === "container");
    expect(containers.map((container) => container.name)).toEqual([names.gate, names.newGate]);
  }
});

async function rulesOfRemainingGate(
  model: ReturnType<typeof makeWorkspaceModel>["model"],
  names: ReturnType<typeof workspaceNames>,
  networkName: string,
): Promise<string | undefined> {
  const containers = model.objects.filter((object) => object.kind === "container");
  expect(containers).toHaveLength(1);
  const gate = containers[0];
  expect(gate?.name).toBe(names.gate);
  expect(gate?.networks?.[networkName]).toBe(addressAt(SUBNET, GATE_OFFSET));
  const entry = gate?.args.find((arg) => arg.startsWith("MANAMURL_GATE_RULES="));
  return entry?.slice("MANAMURL_GATE_RULES=".length);
}

test("EGR-55: no gate goes away before a read of the two gates", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;

  const baseline = makeWorkspaceModel(networkName);
  const baselineEngine = makeRecordingEngine(baseline.model.answer);
  expect(
    await replaceGate(
      {
        engine: baselineEngine,
        clock: new TestClock(0),
        audit: async () => success(true),
        notify: async () => success(true),
      },
      inputFor(networkName),
    ),
  ).toEqual(success(true));
  const commands = baselineEngine.calls
    .filter((call) => call.method === "change")
    .map((call) => call.args.join(" "));
  expect(commands.length).toBeGreaterThan(0);

  for (const command of commands) {
    for (const effect of [true, false]) {
      const { model, names } = makeWorkspaceModel(networkName);
      const engine = makeRecordingEngine(model.answer);
      model.fault(command, unknown("timeout", "x"), 1, effect);
      await replaceGate(
        {
          engine,
          clock: new TestClock(0),
          audit: async () => success(true),
          notify: async () => success(true),
        },
        inputFor(networkName),
      );

      const lostIndex = engine.calls.findIndex((call) => callText(call).includes(command));
      expect(lostIndex).toBeGreaterThanOrEqual(0);
      const rmIndex = engine.calls.findIndex(
        (call, index) =>
          index > lostIndex &&
          call.method === "change" &&
          call.args[0] === "rm" &&
          (call.args.includes(names.gate) || call.args.includes(names.newGate)),
      );
      if (rmIndex !== -1) {
        const namesRead = new Set(
          engine.calls
            .slice(lostIndex + 1, rmIndex)
            .filter(
              (call) =>
                call.method === "inspect" &&
                call.args[0] === "container" &&
                (call.args[1] === names.gate || call.args[1] === names.newGate),
            )
            .map((call) => call.args[1]),
        );
        expect(namesRead.size).toBe(2);
      }

      const rules = await rulesOfRemainingGate(model, names, networkName);
      expect([JSON.stringify(OLD_RULES), JSON.stringify(NEW_RULES)]).toContain(rules ?? "");
    }
  }
});

test("EGR-55: a host that does not answer loses no gate", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;
  const { model, names } = makeWorkspaceModel(networkName);
  let lost = false;
  const engine = makeRecordingEngine((call) => {
    if (lost) {
      return unknown("timeout", "x");
    }
    if (call.method === "change" && call.args[0] === "network" && call.args[1] === "disconnect") {
      lost = true;
      return unknown("timeout", "x");
    }
    return model.answer(call);
  });
  const clock = new TestClock(0);
  let settled = false;
  const pending = replaceGate(
    {
      engine,
      clock,
      audit: async () => success(true),
      notify: async () => success(true),
    },
    inputFor(networkName),
  ).then((result) => {
    settled = true;
    return result;
  });

  await waitFor(() => lost);
  await flush();
  for (let elapsed = 0; elapsed < 60_000; elapsed += 2000) {
    if (!settled) {
      clock.advance(2000);
    } else {
      clock.advance(2000);
    }
    await flush();
  }
  const result = await pending;
  expect(result.kind).toBe("unknown");
  const removed = engine.calls.some(
    (call) =>
      call.method === "change" &&
      call.args[0] === "rm" &&
      (call.args.includes(names.gate) || call.args.includes(names.newGate)),
  );
  expect(removed).toBe(false);
});
