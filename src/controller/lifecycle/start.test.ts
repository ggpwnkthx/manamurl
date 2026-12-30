import { expect, test } from "bun:test";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { type StartStep, startWorkspace } from "./start";

const STEP_NAMES = ["images", "repository", "containers"] as const;

test("LFC-3: a step that is not known does not give running", async () => {
  const counts = [0, 0, 0];
  let failingIndex = 0;
  let outcomeKind: "failure" | "unknown" = "failure";
  const steps: StartStep[] = STEP_NAMES.map((name, index) => ({
    name,
    run: async (): Promise<Outcome<true>> => {
      counts[index] = (counts[index] ?? 0) + 1;
      if (index === failingIndex) {
        if (outcomeKind === "failure") {
          return failure("x", "text");
        }
        return unknown("timeout", "text");
      }
      return success(true);
    },
  }));
  const bench = await makeLifecycleBench({ steps });
  try {
    const workspaceId = await bench.addWorkspace();
    for (const [index, stepName] of STEP_NAMES.entries()) {
      for (const kind of ["failure", "unknown"] as const) {
        failingIndex = index;
        outcomeKind = kind;
        counts.fill(0);
        const result = await startWorkspace(bench.deps, workspaceId, "first_start");
        if (kind === "failure") {
          expect(result.kind).toBe("failure");
          if (result.kind === "failure") {
            expect(result.reason).toBe("x");
            expect(result.message).toBe(`${stepName}: text`);
          }
        } else {
          expect(result.kind).toBe("unknown");
          if (result.kind === "unknown") {
            expect(result.cause).toBe("timeout");
            expect(result.message).toBe(`${stepName}: text`);
          }
        }
        for (let later = index + 1; later < counts.length; later++) {
          expect(counts[later]).toBe(0);
        }
        expect(bench.read(workspaceId).state).not.toBe("running");
      }
    }
  } finally {
    await bench.stop();
  }
});

test("LFC-3: running comes after the last step", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace();
    const changes: string[] = [];
    const recordState = (): void => {
      const state = bench.read(workspaceId).state;
      if (changes[changes.length - 1] !== state) {
        changes.push(state);
      }
    };
    for (const name of STEP_NAMES) {
      bench.deps.steps.push({
        name,
        run: async (): Promise<Outcome<true>> => {
          recordState();
          return success(true);
        },
      });
    }
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result).toEqual(success({ state: "running" }));
    recordState();
    expect(changes).toEqual(["creating", "running"]);
  } finally {
    await bench.stop();
  }
});
