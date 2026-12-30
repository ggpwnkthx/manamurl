import { expect, test } from "bun:test";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import type { HostEngine } from "../containers/host-engine";
import { workspaceNames } from "../data-model/object-names";
import { startWorkspace } from "./start";

test("LFC-3: the images of a start are in the record", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace();
    let imagesAtFirstCommand: { workspace: string; helper: string } | undefined;
    let commandsSeen = 0;
    const mainName = workspaceNames(workspaceId).main;
    let skippedRead = false;
    const originalHostOf = bench.deps.hostOf;
    bench.deps.hostOf = (hostId) => {
      const host = originalHostOf(hostId);
      if (host.kind !== "success") {
        return host;
      }
      const engine = host.value.engine;
      const beforeCommand = (): void => {
        if (commandsSeen === 0) {
          imagesAtFirstCommand = bench.read(workspaceId).lifecycle?.images;
        }
        commandsSeen += 1;
      };
      const wrapped: HostEngine = {
        facts: engine.facts,
        read: async (args) => {
          beforeCommand();
          return await engine.read(args);
        },
        change: async (args, stdin) => {
          beforeCommand();
          return await engine.change(args, stdin);
        },
        run: async (args, stdin) => {
          beforeCommand();
          return await engine.run(args, stdin);
        },
        inspect: async (kind, name) => {
          if (!skippedRead && kind === "container" && name === mainName) {
            skippedRead = true;
            return await engine.inspect(kind, name);
          }
          beforeCommand();
          return await engine.inspect(kind, name);
        },
        readHostFile: async (path) => {
          beforeCommand();
          return await engine.readHostFile(path);
        },
        openStream: (args) => {
          beforeCommand();
          return engine.openStream(args);
        },
      };
      return { ...host, value: { ...host.value, engine: wrapped } };
    };
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result.kind).toBe("success");
    expect(commandsSeen).toBeGreaterThan(0);
    expect(imagesAtFirstCommand).toEqual({ workspace: "w1", helper: "h1" });
    expect(bench.read(workspaceId).lifecycle?.images).toEqual({
      workspace: "w1",
      helper: "h1",
    });
  } finally {
    await bench.stop();
  }
});
