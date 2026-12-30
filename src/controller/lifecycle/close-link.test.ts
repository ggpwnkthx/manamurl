import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { success } from "../../shared/outcome";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { defaultScript } from "../../testing/test-supervisor";
import { workspaceNames } from "../data-model/object-names";
import { stopWorkspace } from "./stop";

async function waitFor(condition: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    if (await condition()) {
      return;
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  throw new Error("the condition did not become true");
}

test("DGN-48: a supervisor without an answer does not hold the stop", async () => {
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({ answers: { "supervisor.log": [{ silent: true }] } }),
  });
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
    const connected = await bench.deps.links.connect(workspaceId);
    expect(connected.kind).toBe("success");
    const stopping = stopWorkspace(bench.deps, workspaceId);
    await waitFor(async () =>
      (await bench.received()).some((call) => call.method === "supervisor.log"),
    );
    bench.clock.advance(5000);
    expect(await stopping).toEqual(success({ state: "stopped" }));
  } finally {
    await bench.stop();
  }
});

test("DGN-47: the log is in a file before the stop command", async () => {
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({ answers: { "supervisor.log": [{ ok: { text: "line-1" } }] } }),
  });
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
    const connected = await bench.deps.links.connect(workspaceId);
    expect(connected.kind).toBe("success");
    const release = bench.engine.hold(["stop"]);
    const stopping = stopWorkspace(bench.deps, workspaceId);
    await waitFor(() => bench.engine.calls().some((call) => call[0] === "stop"));
    const files = readdirSync(bench.deps.dirs.state).filter(
      (name) => name.startsWith(`supervisor-${workspaceId}-`) && name.endsWith(".log"),
    );
    expect(files.length).toBeGreaterThan(0);
    const name = files[0];
    expect(name).toBeDefined();
    if (name !== undefined) {
      expect(readFileSync(join(bench.deps.dirs.state, name), "utf8")).toContain("line-1");
    }
    release();
    expect(await stopping).toEqual(success({ state: "stopped" }));
  } finally {
    await bench.stop();
  }
});
