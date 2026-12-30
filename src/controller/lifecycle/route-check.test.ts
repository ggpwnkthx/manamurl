import { expect, test } from "bun:test";
import { found, success } from "../../shared/outcome";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { workspaceNames } from "../data-model/object-names";
import { checkWorkspaceRoutes } from "./route-check";

function lifecycleWithImages(adopted: boolean) {
  return {
    taskPrompt: "Test task",
    attempt: 1,
    adopted,
    promptTyped: false,
    images: { workspace: "w1", helper: "h1" },
  };
}

function gateReport(input: {
  workspaceId: string;
  network: string;
  address: string;
  running: boolean;
}) {
  return {
    State: { Running: input.running },
    Config: {
      Env: ['MANAMURL_GATE_RULES={"mode":"public"}'],
      Labels: { "manamurl.workspace": input.workspaceId },
    },
    NetworkSettings: {
      Networks: {
        [input.network]: { IPAddress: input.address },
      },
    },
  };
}

test("LFC-54: a host check stores and removes a network fault", async () => {
  const bench = await makeLifecycleBench();
  try {
    const firstSubnet = "10.213.7.16/28";
    const firstAddress = "10.213.7.18";
    const firstId = await bench.addWorkspace({
      state: "running",
      startSettings: { networkMode: "public", allow: [] },
      lifecycle: lifecycleWithImages(false),
    });
    const firstName = workspaceNames(firstId);
    bench.engine.answer(
      ["inspect", "network", firstName.network],
      success(found({ labels: { "manamurl.subnet": firstSubnet } })),
    );
    bench.engine.answer(
      ["inspect", "container", firstName.gate],
      success(
        found(
          gateReport({
            workspaceId: firstId,
            network: firstName.network,
            address: firstAddress,
            running: false,
          }),
        ),
      ),
    );

    const secondSubnet = "10.213.8.16/28";
    const secondAddress = "10.213.8.18";
    const secondId = await bench.addWorkspace({
      state: "running",
      startSettings: { networkMode: "public", allow: [] },
      networkFault: { cause: "old fault", at: 1 },
      lifecycle: lifecycleWithImages(false),
    });
    const secondName = workspaceNames(secondId);
    bench.engine.answer(
      ["inspect", "network", secondName.network],
      success(found({ labels: { "manamurl.subnet": secondSubnet } })),
    );
    bench.engine.answer(
      ["inspect", "container", secondName.gate],
      success(
        found(
          gateReport({
            workspaceId: secondId,
            network: secondName.network,
            address: secondAddress,
            running: true,
          }),
        ),
      ),
    );

    await checkWorkspaceRoutes(bench.deps, bench.hostId);

    expect(bench.read(firstId).state).toBe("running");
    expect(bench.read(firstId).networkFault?.cause).toBe("the gate does not run");
    expect(bench.read(secondId).state).toBe("running");
    expect("networkFault" in bench.read(secondId)).toBe(false);

    const starts = bench.engine
      .calls()
      .filter((call) => call[0] === "start" && call[call.length - 1] === firstName.gate);
    expect(starts).toHaveLength(1);
  } finally {
    await bench.stop();
  }
});

test("LFC-54: a workspace without a gate gets no route check", async () => {
  const bench = await makeLifecycleBench();
  try {
    await bench.addWorkspace({
      state: "running",
      startSettings: { networkMode: "open", allow: [] },
      lifecycle: lifecycleWithImages(false),
    });
    await bench.addWorkspace({
      state: "running",
      startSettings: { networkMode: "public", allow: [] },
      lifecycle: lifecycleWithImages(true),
    });
    await checkWorkspaceRoutes(bench.deps, bench.hostId);
    expect(bench.engine.calls()).toEqual([]);
  } finally {
    await bench.stop();
  }
});
