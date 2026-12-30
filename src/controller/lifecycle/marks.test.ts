import { expect, test } from "bun:test";
import { failure, success, unknown } from "../../shared/outcome";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { updateNetworkFault } from "../network-access/network-fault";
import { archiveWorkspace, unarchiveWorkspace } from "./marks";

test("LFC-54: a network fault keeps the state running", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const set = await updateNetworkFault(
      bench.deps.store,
      workspaceId,
      success({ fault: true, cause: "no route" }),
    );
    expect(set).toEqual(success(true));
    expect(bench.read(workspaceId).state).toBe("running");
    expect(bench.read(workspaceId).networkFault?.cause).toBe("no route");

    const cleared = await updateNetworkFault(
      bench.deps.store,
      workspaceId,
      success({ fault: false }),
    );
    expect(cleared).toEqual(success(true));
    expect(bench.read(workspaceId).state).toBe("running");
    expect("networkFault" in bench.read(workspaceId)).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("LFC-56: the removal of the mark starts nothing", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ state: "stopped", archived: true });
    const result = await unarchiveWorkspace(bench.deps, workspaceId);
    expect(result).toEqual(success(true));
    expect(bench.read(workspaceId).archived).toBe(false);
    expect(bench.read(workspaceId).state).toBe("stopped");
    expect(bench.engine.calls()).toEqual([]);
  } finally {
    await bench.stop();
  }
});

test("LFC-57: an archive on a host without an answer sets only the mark", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    bench.deps.hostOf = () => failure("host_not_online", "The host is not online.");
    const result = await archiveWorkspace(bench.deps, workspaceId);
    expect(result).toEqual(
      success({
        archived: true,
        stopped: unknown("no_answer", "The host does not answer."),
      }),
    );
    expect(bench.read(workspaceId).archived).toBe(true);
    expect(bench.read(workspaceId).state).toBe("running");
    expect(bench.engine.calls()).toEqual([]);
  } finally {
    await bench.stop();
  }
});
