import { expect, test } from "bun:test";
import { listContainers } from "../../src/controller/engine-results/container-list";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { ensureObject } from "../../src/controller/engine-results/make-object";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { forEachTarget } from "../../src/testing/e2e-target";

forEachTarget("engine results", (target) => {
  test("TST-39 ENG-9 ENG-15: a volume is made, read and removed on the real engine", async () => {
    const volume = { kind: "volume" as const, name: `manamurl-e2e-${target.runId}` };
    const made = await ensureObject(target.engine, {
      object: volume,
      args: ["volume", "create", "--label", "manamurl.managed=1", volume.name],
      isOurs: (data) => data.labels["manamurl.managed"] === "1",
    });
    expect(made.kind).toBe("success");
    if (made.kind === "success") {
      expect(made.value.data.labels["manamurl.managed"]).toBe("1");
    }

    const read = await inspectObject(target.engine, volume);
    expect(read.kind).toBe("success");
    if (read.kind === "success") {
      expect(read.value.found).toBe(true);
      if (read.value.found) {
        expect(read.value.item.labels["manamurl.managed"]).toBe("1");
      }
    }

    const containers = await listContainers(target.engine);
    expect(containers.kind).toBe("success");
    if (containers.kind === "success") {
      expect(Array.isArray(containers.value)).toBe(true);
    }

    const removed = await removeObject(target.engine, volume);
    expect(removed.kind).toBe("success");

    const after = await inspectObject(target.engine, volume);
    expect(after.kind).toBe("success");
    if (after.kind === "success") {
      expect(after.value.found).toBe(false);
    }
  });
});
