import { expect, test } from "bun:test";
import { notKnown } from "../../shared/known";
import { workspaceKind } from "../../shared/records/projects";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { readWorkspaceViews } from "./workspace-view";

test("LFC-7 ENG-23: a list that is not known gives unreachable", async () => {
  const bench = await makeLifecycleBench({ workspaces: 2 });
  try {
    const lists = new Map([
      [bench.hostId, { containers: notKnown("time limit"), lastAnswerAt: 9000 }],
    ]);
    const views = readWorkspaceViews(bench.deps, lists);
    expect(views).toHaveLength(2);
    expect(views.every((view) => view.shown.state === "unreachable")).toBe(true);
    expect(views.some((view) => view.shown.state === "stopped")).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("ENG-21: a list that is not known changes no stored state", async () => {
  const bench = await makeLifecycleBench({ workspaces: 2 });
  try {
    const before = bench.deps.store
      .list(workspaceKind)
      .map((record) => structuredClone(record.value));
    const lists = new Map([
      [bench.hostId, { containers: notKnown("time limit"), lastAnswerAt: 9000 }],
    ]);
    readWorkspaceViews(bench.deps, lists);
    const after = bench.deps.store
      .list(workspaceKind)
      .map((record) => structuredClone(record.value));
    expect(after).toEqual(before);
  } finally {
    await bench.stop();
  }
});
