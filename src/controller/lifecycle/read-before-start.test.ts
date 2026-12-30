import { expect, test } from "bun:test";
import { unknown } from "../../shared/outcome";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { defaultScript } from "../../testing/test-supervisor";
import { workspaceNames } from "../data-model/object-names";
import { startWorkspace } from "./start";

test("LFC-10: a read comes before the first removal", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace();
    const names = workspaceNames(workspaceId);
    await bench.engine.change([
      "create",
      "--name",
      names.main,
      "--label",
      `manamurl.workspace=${workspaceId}`,
      "w1",
    ]);
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result.kind).toBe("success");
    const calls = bench.engine.calls();
    const inspectIndex = calls.findIndex(
      (call) => call[0] === "inspect" && call[1] === "container" && call[2] === names.main,
    );
    const rmIndex = calls.findIndex((call) => call[0] === "rm");
    expect(inspectIndex).toBeGreaterThanOrEqual(0);
    expect(rmIndex).toBeGreaterThanOrEqual(0);
    expect(inspectIndex).toBeLessThan(rmIndex);
  } finally {
    await bench.stop();
  }
});

test("LFC-11: no answer to the read changes nothing", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace();
    bench.engine.answer(["inspect", "container"], unknown("timeout", "x"));
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result.kind).toBe("unknown");
    const calls = bench.engine.calls();
    expect(calls.some((call) => call[0] === "rm" || call[0] === "create")).toBe(false);
    expect(bench.read(workspaceId).state).toBe("stopped");
  } finally {
    await bench.stop();
  }
});

test("LFC-11: a container that runs without an answer of its supervisor is not known", async () => {
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({ answers: { hello: [{ silent: true }] } }),
  });
  try {
    const workspaceId = await bench.addWorkspace();
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: true });
    const starting = startWorkspace(bench.deps, workspaceId, "first_start");
    for (let index = 0; index < 10_000; index++) {
      if (bench.deps.links.get(workspaceId).found) {
        break;
      }
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    bench.clock.advance(60000);
    const result = await starting;
    expect(result.kind).toBe("unknown");
    const calls = bench.engine.calls();
    expect(calls.some((call) => ["rm", "create", "stop", "start"].includes(call[0] ?? ""))).toBe(
      false,
    );
    expect(bench.read(workspaceId).state).toBe("stopped");
  } finally {
    await bench.stop();
  }
});

test("LFC-12 LFC-13: a start keeps a container with an agent that runs", async () => {
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({
      answers: {
        hello: [
          {
            ok: {
              protocol: 1,
              instance: "a".repeat(32),
              revision: 0,
              supports: [],
              needs: [],
              terminals: [
                {
                  terminal: "agent",
                  generation: 1,
                  cols: 80,
                  rows: 24,
                  state: "running",
                  exitCode: null,
                },
              ],
            },
          },
        ],
      },
    }),
  });
  try {
    const workspaceId = await bench.addWorkspace();
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: true });
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result.kind).toBe("success");
    const calls = bench.engine.calls();
    expect(calls.every((call) => call[0] === "inspect" || call[0] === "openStream")).toBe(true);
    expect(bench.read(workspaceId).state).toBe("running");
  } finally {
    await bench.stop();
  }
});
