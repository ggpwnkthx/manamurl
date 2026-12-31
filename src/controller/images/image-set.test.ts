import { expect, test } from "bun:test";
import { success } from "../../shared/outcome";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import type { BuildSettings } from "./base-image";
import { createImageBuilder, type ImageBuilder } from "./image-builder";
import { ensureWorkspaceImages, type ImageProgress } from "./image-set";
import { PINS } from "./pins";
import { productPrograms } from "./workspace-image";

const encoder = new TextEncoder();

function accessFor(engine: FakeEngine): EngineAccess {
  return {
    kind: "podman",
    program: engine.program,
    route: { kind: "local" },
    clock: new TestClock(0),
  };
}

function settingsWith(network: string | undefined): BuildSettings {
  return {
    osImage: `${PINS.osImage.name}@${PINS.osImage.digest}`,
    ...(network === undefined ? {} : { network }),
    registry: "https://registry.npmjs.org",
    certificates: [],
    processor: "x86_64",
  };
}

function absentAnswer(): { stderr: string; exitCode: number } {
  return { stderr: "Error: x: image not known", exitCode: 125 };
}

function imageFixture(type: "base" | "helper" | "workspace"): string {
  return JSON.stringify([
    {
      Id: `sha256:image-${type}`,
      Config: {
        Labels: {
          "manamurl.managed": "1",
          "manamurl.image": type,
        },
      },
    },
  ]);
}

function imageRules() {
  return (["base", "helper", "workspace"] as const).flatMap((type) => [
    { match: ["image", "inspect"], times: 1, answer: absentAnswer() },
    { match: ["build"], times: 1, answer: { stdout: "", exitCode: 0 } },
    {
      match: ["image", "inspect"],
      times: 1,
      answer: { stdout: imageFixture(type), exitCode: 0 },
    },
  ]);
}

async function buildCommands(network: string | undefined): Promise<string[][]> {
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules(imageRules());
    const result = await ensureWorkspaceImages(createImageBuilder(), {
      hostId: "host-a",
      engine: accessFor(engine),
      settings: settingsWith(network),
      programs: productPrograms(),
      onProgress: () => {},
    });
    expect(result.kind).toBe("success");
    return engine.calls().map((call) => call.argv);
  } finally {
    engine.remove();
  }
}

test("IMG-15: each build uses the network of the settings", async () => {
  const withHost = await buildCommands("host");
  const hostBuilds = withHost.filter((argv) => argv[0] === "build");
  expect(hostBuilds).toHaveLength(3);
  for (const argv of hostBuilds) {
    const index = argv.indexOf("--network");
    expect(index).toBeGreaterThanOrEqual(0);
    expect(argv[index + 1]).toBe("host");
  }

  const withoutNetwork = await buildCommands(undefined);
  const plainBuilds = withoutNetwork.filter((argv) => argv[0] === "build");
  expect(plainBuilds).toHaveLength(3);
  for (const argv of plainBuilds) {
    expect(argv).not.toContain("--network");
  }
});

test("IMG-39: the progress has the type and the last line", async () => {
  const progress: ImageProgress[] = [];
  const builder: ImageBuilder = {
    async ensure(request) {
      if (request.definition.type === "base") {
        request.onOutput?.(encoder.encode("STEP 1\nSTEP"), "stdout");
        request.onOutput?.(encoder.encode(" 2\nSTEP 3\n"), "stdout");
      }
      return success({
        name: `localhost/manamurl/${request.definition.type}:00000000000000000000000000000000`,
        id: `sha256:${request.definition.type}`,
        built: false,
      });
    },
  };
  const engine: EngineAccess = {
    kind: "podman",
    program: "podman",
    route: { kind: "local" },
    clock: new TestClock(0),
  };
  const result = await ensureWorkspaceImages(builder, {
    hostId: "host-a",
    engine,
    settings: settingsWith(undefined),
    programs: productPrograms(),
    onProgress: (item) => {
      progress.push(item);
    },
  });
  expect(result.kind).toBe("success");
  expect(progress).toEqual([
    { type: "base", line: "STEP 1" },
    { type: "base", line: "STEP 3" },
  ]);
});

test("IMG-47: the custom image comes before its workspace image", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const custom = {
      name: "docker.io/a/b:1",
      digest: `sha256:${"a".repeat(64)}`,
      at: 0,
    };
    const reference = `docker.io/a/b@${custom.digest}`;
    engine.setRules([
      { match: ["image", "inspect"], times: 1, answer: absentAnswer() },
      { match: ["build"], times: 1, answer: { stdout: "", exitCode: 0 } },
      {
        match: ["image", "inspect"],
        times: 1,
        answer: { stdout: imageFixture("base"), exitCode: 0 },
      },
      { match: ["image", "inspect"], times: 1, answer: absentAnswer() },
      { match: ["build"], times: 1, answer: { stdout: "", exitCode: 0 } },
      {
        match: ["image", "inspect"],
        times: 1,
        answer: { stdout: imageFixture("helper"), exitCode: 0 },
      },
      { match: ["image", "inspect", reference], times: 2, answer: absentAnswer() },
      {
        match: ["pull", reference],
        answer: { stderr: "Error: manifest unknown", exitCode: 125 },
      },
    ]);
    const result = await ensureWorkspaceImages(createImageBuilder(), {
      hostId: "host-a",
      engine: accessFor(engine),
      settings: settingsWith(undefined),
      programs: productPrograms(),
      custom,
      onProgress: () => {},
    });
    expect(result.kind).not.toBe("success");
    expect(JSON.stringify(result)).toContain("manifest unknown");
    const calls = engine.calls().map((call) => call.argv);
    const pullIndex = calls.findIndex((argv) => argv[0] === "pull" && argv[1] === reference);
    expect(pullIndex).toBeGreaterThanOrEqual(0);
    expect(calls.slice(pullIndex + 1).some((argv) => argv.includes("build"))).toBe(false);
  } finally {
    engine.remove();
  }
});
