import { expect, test } from "bun:test";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { startWorkspace } from "./start";
import { WorkspaceLocks } from "./workspace-lock";

test("LFC-5: two sequences of one workspace do not mix", async () => {
  const locks = new WorkspaceLocks();
  const written: string[] = [];
  let releaseFirst: () => void = () => {};
  let firstStarted: () => void = () => {};
  const firstStartedPromise = new Promise<void>((resolve) => {
    firstStarted = resolve;
  });

  const first = locks.run("w1abcd", "a", async () => {
    written.push("a1");
    firstStarted();
    await new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    written.push("a2");
  });

  await firstStartedPromise;
  const second = locks.run("w1abcd", "b", async () => {
    written.push("b1");
    written.push("b2");
  });

  const other = await locks.run("w2abcd", "c", async () => "other");
  expect(other).toBe("other");
  expect(written).toEqual(["a1"]);

  releaseFirst();
  await Promise.all([first, second]);
  expect(written).toEqual(["a1", "a2", "b1", "b2"]);
});

test("LFC-5: a fault in one sequence frees the lock", async () => {
  const locks = new WorkspaceLocks();
  await expect(
    locks.run("w1abcd", "first", async () => {
      throw new Error("boom");
    }),
  ).rejects.toThrow("boom");
  const value = await locks.run("w1abcd", "second", async () => "value");
  expect(value).toBe("value");
  expect(locks.busy("w1abcd").found).toBe(false);
});

test("LFC-6: an archived workspace and a removal refuse a start", async () => {
  const bench = await makeLifecycleBench();
  try {
    const archivedId = await bench.addWorkspace({ archived: true });
    const removingId = await bench.addWorkspace({ state: "removing" });

    const archived = await startWorkspace(bench.deps, archivedId, "first_start");
    expect(archived.kind).toBe("failure");
    if (archived.kind === "failure") {
      expect(archived.reason).toBe("archived");
      expect(archived.message).toBe("The workspace is archived. Remove the archived mark first.");
    }

    const removing = await startWorkspace(bench.deps, removingId, "first_start");
    expect(removing.kind).toBe("failure");
    if (removing.kind === "failure") {
      expect(removing.reason).toBe("removing");
      expect(removing.message).toBe("The workspace is in removal.");
    }

    expect(bench.engine.calls()).toEqual([]);
  } finally {
    await bench.stop();
  }
});
