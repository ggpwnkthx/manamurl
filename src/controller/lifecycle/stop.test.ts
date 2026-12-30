import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failure, unknown } from "../../shared/outcome";
import { makeLifecycleBench, runControllerChild } from "../../testing/lifecycle-bench";
import { workspaceNames } from "../data-model/object-names";
import { stopWorkspace } from "./stop";

function runningOf(item: unknown): unknown {
  if (typeof item !== "object" || item === null || !("State" in item)) {
    return undefined;
  }
  const state = item.State;
  if (typeof state !== "object" || state === null || !("Running" in state)) {
    return undefined;
  }
  return state.Running;
}

test("LFC-26: a container that runs keeps the state stopping", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    await bench.engine.change([
      "create",
      "--name",
      names.main,
      "--label",
      `manamurl.workspace=${workspaceId}`,
      "w1",
    ]);
    await bench.engine.change(["start", names.main]);
    bench.engine.answer(["stop"], failure("refused", "cannot stop"));

    const result = await stopWorkspace(bench.deps, workspaceId);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.message).toBe("cannot stop");
    }
    expect(bench.read(workspaceId).state).toBe("stopping");
    if (result.kind === "failure") {
      expect(result.message).toContain("cannot stop");
    }
    const inspected = await bench.engine.inspect("container", names.main);
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success" && inspected.value.found) {
      expect(runningOf(inspected.value.item)).toBe(true);
    }
  } finally {
    await bench.stop();
  }
});

test("LFC-26 ENG-16: no answer keeps the state stopping", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    bench.engine.answer(["stop"], unknown("no_answer", "the stop gave no answer"));
    bench.engine.answer(
      ["inspect", "container"],
      unknown("no_answer", "the inspect gave no answer"),
    );

    const result = await stopWorkspace(bench.deps, workspaceId);
    expect(result.kind).toBe("unknown");
    expect(bench.read(workspaceId).state).toBe("stopping");
  } finally {
    await bench.stop();
  }
});

test("LFC-3: the store has stopping before the first engine command of a stop", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-stop-"));
  try {
    const setup = await makeLifecycleBench({ directory });
    let workspaceId: string;
    try {
      workspaceId = await setup.addWorkspace({ state: "running" });
      const names = workspaceNames(workspaceId);
      await setup.engine.change([
        "create",
        "--name",
        names.main,
        "--label",
        `manamurl.workspace=${workspaceId}`,
        "w1",
      ]);
      await setup.engine.change(["start", names.main]);
    } finally {
      await setup.stop();
    }
    const child = runControllerChild(directory, ["--hold", "stop", "stop", workspaceId]);
    try {
      await child.waitFor("held");
      await child.kill();
    } finally {
      await child.kill();
    }
    const verify = await makeLifecycleBench({ directory });
    try {
      expect(verify.read(workspaceId).state).toBe("stopping");
    } finally {
      await verify.stop();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
