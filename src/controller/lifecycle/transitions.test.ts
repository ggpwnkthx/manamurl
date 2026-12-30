import { expect, test } from "bun:test";
import { success } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { changeState, TRANSITIONS, type TransitionId } from "./transitions";

const STORED_STATES = ["creating", "running", "stopping", "stopped", "error", "removing"] as const;

const ACCEPTED: readonly {
  id: TransitionId;
  from: readonly (typeof STORED_STATES)[number][];
  to: (typeof STORED_STATES)[number];
}[] = [
  { id: "T4", from: ["creating"], to: "running" },
  { id: "T5", from: ["creating"], to: "stopping" },
  { id: "T6", from: ["running"], to: "creating" },
  { id: "T7", from: ["running"], to: "stopping" },
  { id: "T8", from: ["running"], to: "stopped" },
  { id: "T9", from: ["stopping"], to: "stopped" },
  { id: "T10", from: ["stopping"], to: "error" },
  { id: "T11", from: ["stopped"], to: "creating" },
  { id: "T12", from: ["error"], to: "creating" },
  { id: "T13", from: ["error"], to: "stopping" },
  { id: "T14", from: ["creating", "running", "stopping", "stopped", "error"], to: "removing" },
  { id: "T15", from: ["removing"], to: "error" },
  { id: "T17", from: ["stopped"], to: "running" },
];

test("LFC-1: a workspace has one stored state of table 1", () => {
  const base = {
    id: "w1abcd",
    name: "workspace-w1abcd",
    projectId: "project1",
    hostId: "local",
    state: "stopped",
    role: "independent",
    agentStartMark: "none",
    branch: "main",
    baseCommit: "0".repeat(40),
    startSettings: {},
    archived: false,
    pinned: false,
    lifecycle: {
      taskPrompt: "Test task",
      attempt: 1,
      adopted: false,
      promptTyped: false,
    },
  };
  for (const state of STORED_STATES) {
    expect(workspaceKind.schema.safeParse({ ...base, state }).success).toBe(true);
  }
  for (const state of ["unreachable", "x"]) {
    expect(workspaceKind.schema.safeParse({ ...base, state }).success).toBe(false);
  }
  const withoutState: Record<string, unknown> = { ...base };
  delete withoutState.state;
  expect(workspaceKind.schema.safeParse(withoutState).success).toBe(false);
});

test("LFC-2: only the rows of table 3 change the state", async () => {
  const bench = await makeLifecycleBench();
  try {
    for (const state of STORED_STATES) {
      for (const transition of ACCEPTED) {
        const workspaceId = await bench.addWorkspace({ state });
        const before = bench.read(workspaceId);
        const result = await changeState(bench.deps, workspaceId, transition.id);
        if (transition.from.includes(state)) {
          expect(result).toEqual(success(true));
          expect(bench.read(workspaceId).state).toBe(transition.to);
        } else {
          expect(result.kind).toBe("failure");
          if (result.kind === "failure") {
            expect(result.reason).toBe("not_permitted");
            expect(result.message).toBe(`${transition.id} is not permitted from ${state}.`);
          }
          expect(bench.read(workspaceId)).toEqual(before);
        }
      }
    }
  } finally {
    await bench.stop();
  }
});

const RECORD_TRANSITION_IDS: readonly TransitionId[] = ["T1", "T2", "T3", "T16", "T18"];

test("LFC-53: an adopted workspace follows only its container", async () => {
  const bench = await makeLifecycleBench();
  try {
    for (const transition of TRANSITIONS) {
      if (RECORD_TRANSITION_IDS.includes(transition.id)) {
        continue;
      }
      const fromState = transition.from[0];
      const toState = transition.to;
      if (fromState === undefined || fromState === "none" || toState === "none") {
        throw new Error(`the transition ${transition.id} has no stored state`);
      }
      const workspaceId = await bench.addWorkspace({
        state: fromState,
        lifecycle: {
          taskPrompt: "Test task",
          attempt: 1,
          adopted: true,
          promptTyped: false,
        },
      });
      const result = await changeState(bench.deps, workspaceId, transition.id);
      if (transition.id === "T8" || transition.id === "T17") {
        expect(result).toEqual(success(true));
        expect(bench.read(workspaceId).state).toBe(toState);
      } else {
        expect(result.kind).toBe("failure");
        if (result.kind === "failure") {
          expect(result.reason).toBe("adopted");
          expect(result.message).toBe(
            "A different controller can control this workspace. Take over the workspace first.",
          );
        }
        expect(bench.read(workspaceId).state).toBe(fromState);
      }
    }
  } finally {
    await bench.stop();
  }
});
