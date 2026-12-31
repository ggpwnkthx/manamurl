import { expect, test } from "bun:test";
import { DEFAULT_GLOBAL_SETTINGS } from "../../shared/global-settings";
import { failure, success } from "../../shared/outcome";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import type { HostEngine } from "../containers/host-engine";
import { workspaceNames } from "../data-model/object-names";
import type { ImageBuilder } from "../images/image-builder";
import { productBuild } from "../images/product-build";
import { startWorkspace } from "./start";
import { productImages } from "./start-images";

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

test("IMG-18: a start with an absent certificate file starts no build", async () => {
  let builds = 0;
  const builder: ImageBuilder = {
    async ensure() {
      builds += 1;
      return failure("refused", "The builder was called.");
    },
  };
  const images = productImages(
    builder,
    async (host) =>
      await productBuild(
        {
          ...DEFAULT_GLOBAL_SETTINGS,
          build: { ...DEFAULT_GLOBAL_SETTINGS.build, caFile: "/absent/ca.pem" },
        },
        [],
        host.engine.facts.architecture,
      ),
  );
  const bench = await makeLifecycleBench({
    steps: [
      {
        name: "images",
        run: async (context) => {
          const result = await images(context);
          if (result.kind !== "success") {
            return result;
          }
          return success(true);
        },
      },
    ],
  });
  try {
    const workspaceId = await bench.addWorkspace();
    const started = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(started.kind).toBe("failure");
    if (started.kind !== "failure") {
      throw new Error("the start with an absent certificate file did not fail");
    }
    expect(started.message).toContain("/absent/ca.pem");
    expect(builds).toBe(0);
    expect(bench.commands().some((call) => call.argv[0] === "create")).toBe(false);
  } finally {
    await bench.stop();
  }
});
