import { expect, test } from "bun:test";
import { found, success, unknown } from "../../shared/outcome";
import { gateReplacement } from "../../shared/records/gate-replacement";
import { hostKind } from "../../shared/records/hosts";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { workspaceNames } from "../data-model/object-names";
import { GATE_OFFSET } from "../network-access/gate-container";
import { addressAt } from "../network-access/workspace-network";
import { onHostOnline } from "./host-events";

test("EGR-56: a host that comes online continues its replacement", async () => {
  const bench = await makeLifecycleBench({ hosts: 2 });
  try {
    const otherHost = bench.deps.store
      .list(hostKind)
      .find((stored) => stored.value.id !== bench.hostId);
    expect(otherHost).toBeDefined();
    if (otherHost === undefined) {
      return;
    }
    const firstId = await bench.addWorkspace({ state: "running" });
    const secondId = await bench.addWorkspace({ state: "running" });
    const otherId = await bench.addWorkspace({
      state: "running",
      hostId: otherHost.value.id,
    });
    const subnet = "10.213.7.16/28";
    const image = "localhost/manamurl-test:workspace";
    const oldRules = { mode: "allowlist" as const, allow: ["listed.test"] };
    const newRules = { mode: "allowlist" as const, allow: ["unlisted.test"] };
    for (const workspaceId of [firstId, secondId, otherId]) {
      const stored = await bench.deps.store.put(gateReplacement, {
        workspaceId,
        operationId: "a".repeat(32),
        projectId: bench.projectId,
        network: workspaceNames(workspaceId).network,
        subnet,
        image,
        newRules,
        oldRules,
        startedAt: bench.clock.now(),
      });
      expect(stored.kind).toBe("success");
    }

    const first = workspaceNames(firstId);
    bench.engine.answer(["inspect", "container", first.gate], unknown("timeout", "no answer"));
    bench.engine.answer(["inspect", "container", first.newGate], unknown("timeout", "no answer"));

    const second = workspaceNames(secondId);
    const address = addressAt(subnet, GATE_OFFSET);
    bench.engine.answer(
      ["inspect", "container", second.gate],
      success(
        found({
          State: { Running: true },
          Config: {
            Labels: { "manamurl.workspace": secondId },
            Env: [`MANAMURL_GATE_RULES=${JSON.stringify(oldRules)}`],
          },
          NetworkSettings: { Networks: { [second.network]: { IPAddress: address } } },
        }),
      ),
    );

    await onHostOnline(bench.deps, bench.hostId);

    expect(bench.deps.store.get(gateReplacement, [firstId]).found).toBe(true);
    expect(bench.deps.store.get(gateReplacement, [secondId]).found).toBe(false);
    expect(bench.deps.store.get(gateReplacement, [otherId]).found).toBe(true);
    const other = workspaceNames(otherId);
    const calls = bench.engine.calls();
    expect(calls.some((call) => call.includes(other.gate))).toBe(false);
    expect(calls.some((call) => call.includes(other.newGate))).toBe(false);
  } finally {
    await bench.stop();
  }
});
