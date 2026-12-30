import { expect, test } from "bun:test";
import { success } from "../../shared/outcome";
import { makeLifecycleBench, setBenchOwner } from "../../testing/lifecycle-bench";
import { makeOwnerDirectory } from "../../testing/owner-directory";
import { workspaceNames } from "../data-model/object-names";
import { readOwnership } from "../store/ownership-record";
import { giveOwner, ownerPlace } from "./owner-place";
import { startWorkspace } from "./start";

const LIFECYCLE_WITH_IMAGES = {
  taskPrompt: "Test task",
  attempt: 1,
  adopted: false,
  promptTyped: false,
  images: { workspace: "w1", helper: "h1" },
};

test("STO-31: no answer to the write is examined", async () => {
  const lost = await makeOwnerDirectory();
  const bench = await makeLifecycleBench();
  const originalHostOf = bench.deps.hostOf;
  try {
    const workspaceId = await bench.addWorkspace({ lifecycle: LIFECYCLE_WITH_IMAGES });
    bench.deps.hostOf = (hostId) => {
      const result = originalHostOf(hostId);
      if (result.kind === "success") {
        return success({ ...result.value, engine: lost.engine });
      }
      return result;
    };
    lost.lose("after");
    const given = await giveOwner(bench.deps, workspaceId);
    expect(given).toEqual(success(true));
  } finally {
    bench.deps.hostOf = originalHostOf;
    await bench.stop();
    await lost.remove();
  }

  const starting = await makeLifecycleBench();
  try {
    const workspaceId = await starting.addWorkspace();
    await setBenchOwner(starting, workspaceId, "no_answer");
    const result = await startWorkspace(starting.deps, workspaceId, "first_start");
    expect(result.kind).toBe("unknown");
    const names = workspaceNames(workspaceId);
    const mainCreates = starting.engine
      .calls()
      .filter((call) => call[0] === "create" && call.includes(names.main));
    expect(mainCreates).toHaveLength(0);
  } finally {
    await starting.stop();
  }
});

test("STO-31: a record of a different owner ends a first start", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace();
    const other = {
      controllerId: "b".repeat(32),
      controllerName: "the other controller",
    };
    await setBenchOwner(bench, workspaceId, other);
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.message).toContain(other.controllerName);
    }
    const place = ownerPlace(bench.deps, workspaceId);
    expect(place.kind).toBe("success");
    if (place.kind === "success") {
      const record = await readOwnership(place.value);
      expect(record.kind).toBe("success");
      if (record.kind === "success" && record.value.found) {
        expect(record.value.item).toEqual({
          version: 1,
          controllerId: other.controllerId,
          controllerName: other.controllerName,
          revision: 1,
          changedAt: bench.clock.now(),
        });
      }
    }
  } finally {
    await bench.stop();
  }
});
