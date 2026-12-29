import { expect, test } from "bun:test";
import { unknown } from "../../shared/outcome";
import { type ModelObject, makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { repositoryLabels, workspaceLabels } from "../data-model/object-labels";
import { repositoryVolumeName, workspaceNames } from "../data-model/object-names";
import { removeRepositoryVolume, removeWorkspaceVolume } from "./remove-object";
import { removeWorkspaceContainers } from "./workspace-objects";

function hasRmCall(calls: { args: string[] }[]): boolean {
  return calls.some((call) => call.args.includes("rm"));
}

test("DAT-23: an object with a different label is not removed", async () => {
  const workspaceId = "aaaaaa";
  const projectId = "bbbbbb";
  const name = workspaceNames(workspaceId).codeVolume;
  const expected = { workspaceId, projectId };
  const labels = workspaceLabels(expected);

  for (const key of Object.keys(labels)) {
    for (const mode of ["changed", "absent"] as const) {
      const model = makeObjectModel();
      const changed: Record<string, string> = { ...labels };
      if (mode === "changed") {
        changed[key] = "cccccc";
      } else {
        delete changed[key];
      }
      const volume: ModelObject = {
        kind: "volume",
        name,
        id: "volume-1",
        labels: changed,
        args: [],
      };
      model.objects.push(volume);
      const engine = makeRecordingEngine(model.answer);
      const result = await removeWorkspaceVolume(engine, name, expected);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("labels_differ");
        if (mode === "changed" && key === "manamurl.project") {
          expect(result.message).toBe(
            "manamurl-aaaaaa-code: the label manamurl.project is cccccc and not bbbbbb. Examine the object and remove it with the engine if you do not need it.",
          );
        }
      }
      expect(hasRmCall(engine.calls)).toBe(false);
    }
  }
});

test("DAT-25: an unknown list of users keeps the volume", async () => {
  const model = makeObjectModel();
  const name = repositoryVolumeName("bbbbbb");
  model.objects.push({
    kind: "volume",
    name,
    id: "volume-1",
    labels: repositoryLabels("bbbbbb"),
    args: [],
  });
  model.fault("ps --all", unknown("timeout", "x"));
  const engine = makeRecordingEngine(model.answer);
  const result = await removeRepositoryVolume(engine, "bbbbbb");
  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("timeout");
  }
  expect(hasRmCall(engine.calls)).toBe(false);
  expect(model.objects.some((object) => object.kind === "volume" && object.name === name)).toBe(
    true,
  );
});

test("DAT-23: a container with a different label is not stopped", async () => {
  const model = makeObjectModel();
  const names = workspaceNames("aaaaaa");
  const foreign: ModelObject = {
    kind: "container",
    name: names.main,
    id: "foreign-container",
    labels: workspaceLabels({
      workspaceId: "cccccc",
      projectId: "bbbbbb",
      role: "workspace",
    }),
    image: "localhost/manamurl-test:workspace",
    running: true,
    args: [],
  };
  model.objects.push(foreign);
  const engine = makeRecordingEngine(model.answer);
  const result = await removeWorkspaceContainers(engine, "aaaaaa");
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("labels_differ");
  }
  expect(
    engine.calls.some(
      (call) => call.method === "change" && (call.args[0] === "stop" || call.args[0] === "rm"),
    ),
  ).toBe(false);
});
