import { expect, test } from "bun:test";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { countRunningOfProject } from "./project-count";

test("GIT-2: only running workspaces of the project count", async () => {
  const bench = await makeLifecycleBench();
  try {
    await bench.addWorkspace({ state: "running" });
    await bench.addWorkspace({
      state: "running",
      lifecycle: {
        taskPrompt: "Adopted task",
        attempt: 1,
        adopted: true,
        promptTyped: false,
      },
    });
    await bench.addWorkspace({ state: "stopped" });
    expect(countRunningOfProject(bench.deps.store, bench.projectId)).toBe(2);
    expect(countRunningOfProject(bench.deps.store, "another-project")).toBe(0);
  } finally {
    await bench.stop();
  }
});
