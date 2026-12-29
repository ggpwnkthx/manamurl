import { expect, test } from "bun:test";
import { failure, unknown } from "../../shared/outcome";
import { type ModelObject, makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { workspaceNames } from "../data-model/object-names";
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
};

function isCreateContainer(call: { method: string; args: string[] }): boolean {
  return call.method === "change" && call.args[0] === "create";
}

function isRmCall(call: { method: string; args: string[] }): boolean {
  return call.method === "change" && call.args[0] === "rm";
}

test("DAT-27: a repeat of the creation makes nothing twice", async () => {
  const model = makeObjectModel();
  const firstEngine = makeRecordingEngine(model.answer);
  const first = await createWorkspaceObjects(firstEngine, INPUT);
  expect(first.kind).toBe("success");
  const changes = firstEngine.calls.filter((call) => call.method === "change");
  expect(changes).toHaveLength(6);
  expect(
    changes.filter((call) => call.args[0] === "volume" && call.args[1] === "create"),
  ).toHaveLength(4);
  expect(changes.filter((call) => call.args[0] === "create")).toHaveLength(1);
  expect(changes.filter((call) => call.args[0] === "start")).toHaveLength(1);
  expect(model.objects).toHaveLength(5);

  const secondEngine = makeRecordingEngine(model.answer);
  const second = await createWorkspaceObjects(secondEngine, INPUT);
  expect(second.kind).toBe("success");
  expect(secondEngine.calls.length).toBeGreaterThan(0);
  expect(secondEngine.calls.every((call) => call.method === "inspect")).toBe(true);

  for (const change of changes) {
    const text = change.args.join(" ");
    const interrupted = makeObjectModel();
    interrupted.fault(text, failure("refused", "x"));
    const firstTry = makeRecordingEngine(interrupted.answer);
    const interruptedResult = await createWorkspaceObjects(firstTry, INPUT);
    expect(interruptedResult.kind).toBe("failure");
    if (interruptedResult.kind === "failure") {
      expect(interruptedResult.reason).toBe("refused");
    }

    const nextEngine = makeRecordingEngine(interrupted.answer);
    const next = await createWorkspaceObjects(nextEngine, INPUT);
    expect(next.kind).toBe("success");
    expect(interrupted.objects).toHaveLength(5);
  }
});

test("DAT-27: an unknown read stops the creation", async () => {
  const model = makeObjectModel();
  model.fault("inspect container", unknown("timeout", "x"));
  const engine = makeRecordingEngine(model.answer);
  const result = await createWorkspaceObjects(engine, INPUT);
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
    const result = await createWorkspaceObjects(engine, INPUT);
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
  const created = await createWorkspaceObjects(engine, INPUT);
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
  const created = await createWorkspaceObjects(createdEngine, INPUT);
  expect(created.kind).toBe("success");
  model.fault("rm manamurl-", unknown("timeout", "x"));
  const engine = makeRecordingEngine(model.answer);
  const result = await removeWorkspaceContainers(engine, INPUT.workspaceId);
  expect(result.kind).toBe("unknown");
  const gateName = workspaceNames(INPUT.workspaceId).gate;
  expect(engine.calls.some((call) => call.args.includes(gateName))).toBe(false);
});
