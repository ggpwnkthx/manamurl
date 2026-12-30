import { expect, test } from "bun:test";
import type { HelloAnswer } from "../../shared/link/schemas";
import type { StateChanges } from "../../shared/link/state-event";
import { WorkspaceStatus } from "./workspace-status";

const INSTANCE = "a".repeat(32);

function hello(change: Partial<HelloAnswer> = {}): HelloAnswer {
  return {
    protocol: 1,
    instance: INSTANCE,
    revision: 0,
    supports: [],
    needs: [],
    ...change,
  };
}

function stateChanges(set: Record<string, unknown>, removed: string[]): StateChanges {
  return { set, removed };
}

test("CMP-10: values that are not correct are dropped", () => {
  const status = new WorkspaceStatus();
  status.baseline(
    hello({
      agent: { state: "happy", message: "a\u0007b\u001b[1m" },
      ports: [0, 70000, "x", 8080],
      terminals: [
        { terminal: "web", generation: 1, cols: 80, rows: 24, state: "running", exitCode: null },
        { generation: 1, cols: 80, rows: 24, state: "running", exitCode: null },
      ],
    }),
  );
  const view = status.view();
  expect(view).toBeDefined();
  if (view === undefined) {
    throw new Error("the baseline did not give a view");
  }
  expect(view.agent.state).toBe("unknown");
  expect(view.agent.message?.raw).toBe("ab[1m");
  expect(view.ports).toEqual({ found: true, item: [8080] });
  expect(view.terminals).toHaveLength(1);
  expect(view.terminals[0]?.terminal).toBe("web");
});

test("CMP-10: a list above its limit is cut and marked", () => {
  const cut = new WorkspaceStatus();
  cut.baseline(hello({ ports: Array.from({ length: 2000 }, (_, index) => index + 1) }));
  const cutView = cut.view();
  expect(cutView).toBeDefined();
  if (cutView === undefined) {
    throw new Error("the baseline did not give a view");
  }
  expect(cutView.ports).toEqual({
    found: true,
    item: Array.from({ length: 1024 }, (_, index) => index + 1),
  });
  expect(cutView.cut).toBe(true);

  const full = new WorkspaceStatus();
  full.baseline(hello({ ports: Array.from({ length: 1024 }, (_, index) => index + 1) }));
  expect(full.view()?.cut).toBe(false);

  const notKnown = new WorkspaceStatus();
  notKnown.baseline(hello({ ports: "not_known" }));
  expect(notKnown.view()?.ports).toEqual({ found: false });
});

test("CMP-7 CMP-10: an event changes only its items", () => {
  const status = new WorkspaceStatus();
  status.baseline(hello({ ports: [80] }));
  status.apply("ports", stateChanges({ "8080": true, "0": true }, ["80"]));
  expect(status.view()?.ports).toEqual({ found: true, item: [8080] });
  expect(status.ports()).toEqual({ found: true, item: [8080] });
  status.apply("ports", stateChanges({ "70000": true, x: true }, ["70000"]));
  expect(status.view()?.ports).toEqual({ found: true, item: [8080] });
  expect(status.terminals().size).toBe(0);
});
