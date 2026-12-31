import { expect, test } from "bun:test";
import { success, unknown } from "../../shared/outcome";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { workspaceNames } from "../data-model/object-names";
import { workspaceOutputs } from "./container-outputs";

test("DGN-15: an output without an answer is not known", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    bench.engine.answer(["ps"], success({ stdout: `${names.main}\n${names.gate}\n`, stderr: "" }));
    bench.engine.answer(["logs", "--tail", "40", names.main], unknown("timeout", "time limit"));
    bench.engine.answer(
      ["logs", "--tail", "40", names.gate],
      success({ stdout: "abc", stderr: "" }),
    );

    const result = await workspaceOutputs(bench.deps, workspaceId);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    expect(result.value).toHaveLength(2);
    const main = result.value[0];
    const gate = result.value[1];
    expect(main?.container).toBe(names.main);
    expect(main?.output.known).toBe(false);
    if (main !== undefined && !main.output.known) {
      expect(main.output.cause).toContain("time limit");
    }
    expect(gate?.container).toBe(names.gate);
    expect(gate?.output.known).toBe(true);
    if (gate !== undefined && gate.output.known) {
      expect(gate.output.text.raw).toBe("abc");
    }
  } finally {
    await bench.stop();
  }
});

test("DGN-15: a list without an answer is not an empty list", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    bench.engine.answer(["ps"], unknown("no_answer", "the list gave no answer"));

    const result = await workspaceOutputs(bench.deps, workspaceId);
    expect(result.kind).toBe("unknown");
  } finally {
    await bench.stop();
  }
});
