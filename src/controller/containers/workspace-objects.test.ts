import { expect, test } from "bun:test";
import { failure, unknown } from "../../shared/outcome";
import { type ModelObject, makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { SequenceIdSource } from "../../testing/test-clock";
import { workspaceNames } from "../data-model/object-names";
import { MAIN_OFFSET } from "../network-access/gate-container";
import { addressAt } from "../network-access/workspace-network";
import {
  createWorkspaceObjects,
  removeWorkspaceContainers,
  type WorkspaceObjectsInput,
} from "./workspace-objects";

const INPUT: WorkspaceObjectsInput = {
  workspaceId: "aaaaaa",
  projectId: "bbbbbb",
  images: {
    workspace: "localhost/manamurl-test:workspace",
    helper: "localhost/manamurl-test:helper",
  },
  discovery: {
    workspaceId: "aaaaaa",
    workspaceName: "test-workspace",
    branch: "main",
    baseCommit: "0000000000000000000000000000000000000000",
    harness: "test",
    projectId: "bbbbbb",
    projectName: "test-project",
    source: "https://example.invalid/repo",
  },
  limits: { processes: 512, memoryMiB: 1024, processors: 1.5 },
  network: { mode: "public", rules: { mode: "public" } },
  nestedEngine: false,
};

function isCreateContainer(call: { method: string; args: string[] }): boolean {
  return call.method === "change" && call.args[0] === "create";
}

function isRmCall(call: { method: string; args: string[] }): boolean {
  return call.method === "change" && call.args[0] === "rm";
}

function createdName(call: { method: string; args: string[] }): string | undefined {
  const position = call.args.indexOf("--name");
  return position === -1 ? undefined : call.args[position + 1];
}

test("DAT-27: a repeat of the creation makes nothing twice", async () => {
  const model = makeObjectModel();
  const firstEngine = makeRecordingEngine(model.answer);
  const first = await createWorkspaceObjects(firstEngine, new SequenceIdSource(), INPUT);
  expect(first.kind).toBe("success");
  const changes = firstEngine.calls.filter((call) => call.method === "change");
  expect(changes).toHaveLength(11);
  expect(
    changes.filter((call) => call.args[0] === "volume" && call.args[1] === "create"),
  ).toHaveLength(4);
  expect(
    changes.filter((call) => call.args[0] === "network" && call.args[1] === "create"),
  ).toHaveLength(2);
  expect(changes.filter((call) => call.args[0] === "create")).toHaveLength(2);
  expect(
    changes.filter((call) => call.args[0] === "network" && call.args[1] === "connect"),
  ).toHaveLength(1);
  expect(changes.filter((call) => call.args[0] === "start")).toHaveLength(2);
  expect(model.objects).toHaveLength(8);

  const secondEngine = makeRecordingEngine(model.answer);
  const second = await createWorkspaceObjects(secondEngine, new SequenceIdSource(), INPUT);
  expect(second.kind).toBe("success");
  expect(secondEngine.calls.length).toBeGreaterThan(0);
  expect(secondEngine.calls.every((call) => call.method === "inspect")).toBe(true);

  for (const change of changes) {
    const text = change.args.join(" ");
    const interrupted = makeObjectModel();
    interrupted.fault(text, failure("refused", "x"));
    const firstTry = makeRecordingEngine(interrupted.answer);
    const interruptedResult = await createWorkspaceObjects(firstTry, new SequenceIdSource(), INPUT);
    expect(interruptedResult.kind).toBe("failure");
    if (interruptedResult.kind === "failure") {
      expect(interruptedResult.reason).toBe("refused");
    }

    const nextEngine = makeRecordingEngine(interrupted.answer);
    const next = await createWorkspaceObjects(nextEngine, new SequenceIdSource(), INPUT);
    expect(next.kind).toBe("success");
    expect(interrupted.objects).toHaveLength(8);
  }
});

test("DAT-27: an unknown read stops the creation", async () => {
  const model = makeObjectModel();
  model.fault("inspect container", unknown("timeout", "x"));
  const engine = makeRecordingEngine(model.answer);
  const result = await createWorkspaceObjects(engine, new SequenceIdSource(), INPUT);
  expect(result.kind).toBe("unknown");
  expect(engine.calls.some((call) => isRmCall(call))).toBe(false);
  expect(engine.calls.some((call) => isCreateContainer(call))).toBe(false);
});

test("DAT-26: a container of a different workspace keeps its place", async () => {
  for (const running of [true, false]) {
    const model = makeObjectModel();
    const foreign: ModelObject = {
      kind: "container",
      name: workspaceNames(INPUT.workspaceId).main,
      id: "foreign-container",
      labels: {
        "manamurl.managed": "1",
        "manamurl.workspace": "cccccc",
        "manamurl.project": "bbbbbb",
        "manamurl.role": "workspace",
      },
      image: INPUT.images.workspace,
      running,
      args: [],
    };
    model.objects.push(foreign);
    const engine = makeRecordingEngine(model.answer);
    const result = await createWorkspaceObjects(engine, new SequenceIdSource(), INPUT);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("name_in_use");
    }
    expect(engine.calls.some((call) => isRmCall(call))).toBe(false);
  }
});

test("DAT-27: a removal of the containers keeps the volumes", async () => {
  const model = makeObjectModel();
  const engine = makeRecordingEngine(model.answer);
  const created = await createWorkspaceObjects(engine, new SequenceIdSource(), INPUT);
  expect(created.kind).toBe("success");
  const removalEngine = makeRecordingEngine(model.answer);
  const removed = await removeWorkspaceContainers(removalEngine, INPUT.workspaceId);
  expect(removed.kind).toBe("success");
  expect(model.objects.filter((object) => object.kind === "container")).toHaveLength(0);
  expect(model.objects.filter((object) => object.kind === "volume")).toHaveLength(4);
  const firstInspect = removalEngine.calls.find((call) => call.method === "inspect");
  expect(firstInspect?.args).toEqual(["container", workspaceNames(INPUT.workspaceId).engine]);
  const firstStop = removalEngine.calls.find(
    (call) => call.method === "change" && call.args[0] === "stop",
  );
  expect(firstStop?.args).toEqual(["stop", "--time", "10", workspaceNames(INPUT.workspaceId).main]);
  const secondEngine = makeRecordingEngine(model.answer);
  const second = await removeWorkspaceContainers(secondEngine, INPUT.workspaceId);
  expect(second.kind).toBe("success");
});

test("DAT-27: an end that is not known stops the removal", async () => {
  const model = makeObjectModel();
  const createdEngine = makeRecordingEngine(model.answer);
  const created = await createWorkspaceObjects(createdEngine, new SequenceIdSource(), INPUT);
  expect(created.kind).toBe("success");
  model.fault("rm manamurl-", unknown("timeout", "x"));
  const engine = makeRecordingEngine(model.answer);
  const result = await removeWorkspaceContainers(engine, INPUT.workspaceId);
  expect(result.kind).toBe("unknown");
  const gateName = workspaceNames(INPUT.workspaceId).gate;
  expect(engine.calls.some((call) => call.args.includes(gateName))).toBe(false);
});

test("EGR-6 EGR-7 EGR-11: the network and the gate come before the main container", async () => {
  const model = makeObjectModel();
  const engine = makeRecordingEngine(model.answer);
  const result = await createWorkspaceObjects(engine, new SequenceIdSource(), INPUT);
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  const names = workspaceNames(INPUT.workspaceId);
  expect(result.value.targets.map((target) => target.role).sort()).toEqual(["egress", "workspace"]);
  const changes = engine.calls.filter((call) => call.method === "change");
  const gateCreate = changes.findIndex(
    (call) => call.args[0] === "create" && createdName(call) === names.gate,
  );
  const connect = changes.findIndex(
    (call) => call.args[0] === "network" && call.args[1] === "connect",
  );
  const mainCreate = changes.findIndex(
    (call) => call.args[0] === "create" && createdName(call) === names.main,
  );
  expect(gateCreate).toBeGreaterThanOrEqual(0);
  expect(connect).toBeGreaterThan(gateCreate);
  expect(mainCreate).toBeGreaterThan(connect);
  const mainArgs = changes[mainCreate]?.args ?? [];
  const ipAt = mainArgs.indexOf("--ip");
  expect(ipAt).toBeGreaterThanOrEqual(0);
  const network = model.objects.find(
    (object) => object.kind === "network" && object.name === names.network,
  );
  const subnetAt = network === undefined ? -1 : network.args.indexOf("--subnet");
  const subnet = subnetAt === -1 ? undefined : network?.args[subnetAt + 1];
  expect(subnet).toBeDefined();
  if (subnet !== undefined) {
    expect(mainArgs[ipAt + 1]).toBe(addressAt(subnet, MAIN_OFFSET));
  }
  expect(mainArgs.filter((arg) => arg === "--env")).toHaveLength(6);

  const openModel = makeObjectModel();
  const openEngine = makeRecordingEngine(openModel.answer);
  const openResult = await createWorkspaceObjects(openEngine, new SequenceIdSource(), {
    ...INPUT,
    network: { mode: "open" },
  });
  expect(openResult.kind).toBe("success");
  if (openResult.kind !== "success") {
    throw new Error(openResult.message);
  }
  const openChanges = openEngine.calls.filter((call) => call.method === "change");
  const openCreates = openChanges.filter((call) => call.args[0] === "create");
  expect(openCreates).toHaveLength(1);
  expect(openChanges.every((call) => !call.args.includes("--internal"))).toBe(true);
  expect(openCreates[0]?.args.filter((arg) => arg === "--env")).toHaveLength(0);
  expect(openResult.value.targets).toHaveLength(1);
  expect(openResult.value.targets[0]?.role).toBe("workspace");
});

test("EGR-7: a network without a gate starts no main container", async () => {
  const names = workspaceNames(INPUT.workspaceId);
  const matches = ["network create", `create --name ${names.gate}`, `start ${names.gate}`];
  const faults = [
    { label: "failure", result: failure("refused", "x") },
    { label: "unknown", result: unknown("no_answer", "x") },
  ] as const;

  for (const match of matches) {
    for (const fault of faults) {
      const model = makeObjectModel();
      model.fault(match, fault.result);
      let notKnown = false;
      const engine = makeRecordingEngine((call) => {
        if (notKnown && call.method === "inspect") {
          return unknown("no_answer", "x");
        }
        const answer = model.answer(call);
        if (answer.kind === "unknown") {
          notKnown = true;
        }
        return answer;
      });
      const result = await createWorkspaceObjects(engine, new SequenceIdSource(), INPUT);
      expect(result.kind).toBe(fault.label);
      const mainCreated = engine.calls.some(
        (call) =>
          call.method === "change" && call.args[0] === "create" && createdName(call) === names.main,
      );
      expect(mainCreated).toBe(false);
    }
  }
});
