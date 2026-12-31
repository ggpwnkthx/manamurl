import { expect, test } from "bun:test";
import { systemIdSource } from "../../shared/id-source";
import { makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { workspaceNames } from "../data-model/object-names";
import type { WorkspaceObjectsInput } from "./workspace-objects";
import { createWorkspaceObjects } from "./workspace-objects";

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

test("ISO-43 ISO-44: a host without seccomp makes no object", async () => {
  const model = makeObjectModel();
  const engine = makeRecordingEngine(model.answer, { seccomp: "no" });
  const result = await createWorkspaceObjects(engine, systemIdSource, INPUT);
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("seccomp-absent");
    expect(result.message).toBe(
      "The host does not support seccomp. Use a kernel and an engine with seccomp, then examine the host again.",
    );
  }
  expect(engine.calls).toHaveLength(0);
});

test("ISO-43 ISO-44: a host with an unknown value makes no object", async () => {
  const model = makeObjectModel();
  const engine = makeRecordingEngine(model.answer, { seccomp: "not_known" });
  const result = await createWorkspaceObjects(engine, systemIdSource, INPUT);
  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.message).toBe(
      "It is not known if the host supports seccomp. Examine the host again.",
    );
  }
  expect(engine.calls).toHaveLength(0);
});

test("ISO-43: a host with seccomp continues", async () => {
  const model = makeObjectModel();
  const engine = makeRecordingEngine(model.answer, { seccomp: "yes" });
  const result = await createWorkspaceObjects(engine, systemIdSource, INPUT);
  expect(result.kind).toBe("success");
  expect(engine.calls.length).toBeGreaterThan(0);
  expect(engine.calls[0]).toEqual({
    method: "inspect",
    args: ["volume", workspaceNames(INPUT.workspaceId).codeVolume],
  });
});
