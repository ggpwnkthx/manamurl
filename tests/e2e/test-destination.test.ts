import { expect, test } from "bun:test";
import { runHostCommand } from "../../src/controller/transport/host-command";
import { forEachTarget } from "../../src/testing/e2e-target";
import { startTestDestination, type TestDestination } from "../../src/testing/test-destination";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

forEachTarget("test destination", (target) => {
  test("the destination answers on each port and keeps a log", async () => {
    let destination: TestDestination | undefined;
    let workspace: TestWorkspace | undefined;
    try {
      destination = await startTestDestination(target);
      workspace = await makeTestWorkspace(target, {
        remove: ["--network none"],
        add: ["--network", "bridge"],
      });
      await destination.attach(workspace.name);
      for (const port of [80, 443, 8443, 25]) {
        const result = await workspace.exec([
          "curl",
          "--silent",
          "--show-error",
          `http://listed.test:${port}/`,
        ]);
        expect(result.exitCode).toBe(0);
        expect(result.stdout.split(/\r?\n/)[0]).toBe(`destination ${port}`);
      }
      expect(await destination.log()).toContain("443 GET / HTTP/1.1");
    } finally {
      try {
        if (workspace !== undefined) {
          await workspace.cleanup();
        }
      } finally {
        if (destination !== undefined) {
          await destination.cleanup();
        }
      }
    }
  });

  test("the destination leaves nothing on the engine", async () => {
    let destination: TestDestination | undefined;
    try {
      destination = await startTestDestination(target);
      const containerName = `manamurl-destination-${target.runId}`;
      const network = destination.network;
      await destination.cleanup();
      const containerInspect = await runHostCommand(
        target.engine.route,
        {
          argv: [target.engine.program, "container", "inspect", containerName],
          timeLimitMs: 60000,
        },
        target.engine.clock,
      );
      expect(containerInspect.kind).toBe("success");
      if (containerInspect.kind !== "success") {
        throw new Error(containerInspect.message);
      }
      expect(containerInspect.value.exitCode).not.toBe(0);
      const networkInspect = await runHostCommand(
        target.engine.route,
        {
          argv: [target.engine.program, "network", "inspect", network],
          timeLimitMs: 60000,
        },
        target.engine.clock,
      );
      expect(networkInspect.kind).toBe("success");
      if (networkInspect.kind !== "success") {
        throw new Error(networkInspect.message);
      }
      expect(networkInspect.value.exitCode).not.toBe(0);
    } finally {
      if (destination !== undefined) {
        await destination.cleanup();
      }
    }
  });
});
