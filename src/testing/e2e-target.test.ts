import { expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { openE2eTarget, parseTestTargets } from "./e2e-target";
import { type FakeEngine, makeFakeEngine } from "./fake-engine/fake-engine";
import { runProgram } from "./run-program";

const root = resolve(import.meta.dir, "../..");
const fixturePath = "./src/testing/fixtures/e2e/target.fixture.ts";

async function runFixture(
  engine: FakeEngine,
  environment: Record<string, string>,
): Promise<Awaited<ReturnType<typeof runProgram>>> {
  return await runProgram(["bun", "test", fixturePath], {
    cwd: root,
    env: {
      PATH: `${dirname(engine.program)}:${process.env.PATH ?? ""}`,
      ...environment,
    },
    timeoutMs: 30000,
  });
}

function outputOf(result: {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}): string {
  return `${result.stdout}\n${result.stderr}`;
}

async function runProbeTest(
  engine: FakeEngine,
  source: string,
): Promise<Awaited<ReturnType<typeof runProgram>>> {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-e2e-probe-"));
  const probePath = join(directory, "probe.test.ts");
  try {
    writeFileSync(probePath, source);
    return await runProgram(["bun", "test", probePath], {
      cwd: root,
      env: {
        PATH: `${dirname(engine.program)}:${process.env.PATH ?? ""}`,
      },
      timeoutMs: 30000,
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("TST-10: a list of two test targets runs the tests two times", async () => {
  const parsed = parseTestTargets("podman@local,docker@local");
  expect(parsed.kind).toBe("success");
  if (parsed.kind === "success") {
    expect(parsed.value.map((target) => target.name)).toEqual(["podman@local", "docker@local"]);
    expect(parsed.value.map((target) => target.engine)).toEqual(["podman", "docker"]);
  }
  const bad = parseTestTargets("not-a-target");
  expect(bad.kind).toBe("failure");
  if (bad.kind === "failure") {
    expect(bad.reason).toBe("not_valid");
    expect(bad.message).toBe("not-a-target is not a test target.");
  }

  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([{ match: ["version"], answer: { stdout: "podman version 5.0.0\n" } }]);
    const run = await runFixture(engine, {
      MANAMURL_E2E_HOSTS: "podman@local,podman@local",
    });
    expect(run.kind).toBe("success");
    if (run.kind === "success") {
      expect(run.value.exitCode).toBe(0);
      expect(outputOf(run.value)).toContain("2 pass");
    }
  } finally {
    engine.remove();
  }
});

test("TST-40 TST-41: a run leaves no directory", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-e2e-target-test-"));
  const homesPath = join(directory, "homes.txt");
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([{ match: ["version"], answer: { stdout: "podman version 5.0.0\n" } }]);
    const run = await runFixture(engine, {
      MANAMURL_E2E_HOSTS: "podman@local,podman@local",
      TARGET_HOMES: homesPath,
    });
    expect(run.kind).toBe("success");
    if (run.kind === "success") {
      expect(run.value.exitCode).toBe(0);
    }
    const homes = readFileSync(homesPath, "utf8")
      .split("\n")
      .filter((line) => line.length > 0);
    expect(homes).toHaveLength(2);
    expect(homes[0]).not.toBe(homes[1]);
    for (const home of homes) {
      expect(existsSync(home)).toBe(false);
    }
    await checkContainerCleanupTargeting();
    await checkCleanupFailureReporting();
  } finally {
    engine.remove();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("TST-42: MANAMURL_E2E_CONFIG is a part of the configuration", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-e2e-config-test-"));
  const probePath = join(directory, "probe.test.ts");
  const moduleUrl = new URL("./e2e-target.ts", import.meta.url).href;
  writeFileSync(
    probePath,
    `import { test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openE2eTarget } from ${JSON.stringify(moduleUrl)};
test("config", async () => {
  const target = await openE2eTarget("podman@local");
  try {
    const text = readFileSync(join(target.home, "config", "config.json"), "utf8");
    process.stdout.write("CONFIG_REPORT:" + JSON.stringify(JSON.parse(text)) + "\\n");
  } finally {
    await target.cleanup();
  }
});
`,
  );
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([{ match: ["version"], answer: { stdout: "podman version 5.0.0\n" } }]);
    const run = await runProgram(["bun", "test", probePath], {
      cwd: root,
      env: {
        PATH: `${dirname(engine.program)}:${process.env.PATH ?? ""}`,
        MANAMURL_E2E_CONFIG: '{"build":{"registry":"http://127.0.0.1:1/"}}',
      },
      timeoutMs: 30000,
    });
    expect(run.kind).toBe("success");
    if (run.kind === "success") {
      expect(run.value.exitCode).toBe(0);
      const line = run.value.stdout.split("\n").find((entry) => entry.startsWith("CONFIG_REPORT:"));
      expect(line).toBeDefined();
      const config = JSON.parse((line ?? "CONFIG_REPORT:{}").slice("CONFIG_REPORT:".length)) as {
        modelCatalog?: unknown;
        build?: unknown;
      };
      expect(config.modelCatalog).toBe("off");
      expect(config.build).toEqual({ registry: "http://127.0.0.1:1/" });
    }
  } finally {
    engine.remove();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("TST-10: a test target without an answer fails the run", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([{ match: ["version"], answer: { exitCode: 1 } }]);
    const run = await runFixture(engine, { MANAMURL_E2E_HOSTS: "podman@local" });
    expect(run.kind).toBe("success");
    if (run.kind === "success") {
      expect(run.value.exitCode).toBe(1);
      expect(outputOf(run.value)).toContain("podman@local");
    }
  } finally {
    engine.remove();
  }
});

async function checkContainerCleanupTargeting(): Promise<void> {
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([
      { match: ["version"], answer: { stdout: "podman version 5.0.0\n" } },
      { match: ["run"], answer: {} },
      { match: ["create"], answer: {} },
      { match: ["rm", "named"], answer: {} },
      { match: ["rm", "created"], answer: {} },
      { match: ["rm", "workspace-created"], answer: {} },
      { match: ["rm", "gate-created"], answer: {} },
      { match: ["rm", "engine-created"], answer: {} },
      { match: ["rm", "restart-created"], answer: {} },
      { match: ["network", "rm", "network-created"], answer: {} },
    ]);
    const e2eUrl = new URL("./e2e-target.ts", import.meta.url).href;
    const engineUrl = new URL("../controller/engine-results/engine.ts", import.meta.url).href;
    const containerSpecUrl = new URL("../controller/containers/container-spec.ts", import.meta.url)
      .href;
    const workspaceNetworkUrl = new URL(
      "../controller/network-access/workspace-network.ts",
      import.meta.url,
    ).href;
    const run = await runProbeTest(
      engine,
      `import { test } from "bun:test";
import { openE2eTarget } from ${JSON.stringify(e2eUrl)};
import { changeEngine } from ${JSON.stringify(engineUrl)};
import { renderCreateArgs } from ${JSON.stringify(containerSpecUrl)};
import { networkCreateArgs } from ${JSON.stringify(workspaceNetworkUrl)};
test("cleanup parser", async () => {
  const target = await openE2eTarget("podman@local");
  const facts = {
    engine: "podman",
    version: "5.7.0",
    architecture: "x86_64",
    seccomp: "yes",
    appArmor: "no",
  };
  const workspaceSpec = {
    name: "workspace-created",
    role: "workspace",
    image: "image",
    command: ["sleep", "infinity"],
    network: { kind: "network", name: "workspace-network", address: "10.213.7.19" },
    volumes: [{ name: "workspace-volume", at: "/workspace", readOnly: false }],
    tmpfs: [{ at: "/tmp", sizeMiB: 64 }],
    limits: { processes: 4096, memoryMiB: 1024, processors: 2 },
    labels: { "manamurl.workspace": "workspace-created" },
    env: { A: "B" },
    interactive: true,
  };
  const gateSpec = {
    name: "gate-created",
    role: "egress",
    image: "image",
    command: ["sleep", "infinity"],
    network: { kind: "network", name: "workspace-network", address: "10.213.7.18" },
    volumes: [],
    tmpfs: [{ at: "/tmp" }],
    limits: { processes: 128, memoryMiB: 256 },
    labels: { "manamurl.workspace": "workspace-created" },
    env: { MANAMURL_GATE_SUBNET: "10.213.7.16/28" },
  };
  const engineSpec = {
    name: "engine-created",
    role: "engine",
    image: "image",
    command: ["sleep", "infinity"],
    network: { kind: "container", name: "workspace-created" },
    volumes: [{ name: "engine-volume", at: "/storage", readOnly: false }],
    tmpfs: [{ at: "/tmp" }],
    limits: { processes: 2048, memoryMiB: 512 },
    labels: { "manamurl.workspace": "workspace-created" },
    env: {},
  };
  const commands = [
    ["run", "image", "tool", "--name", "unrelated"],
    ["run", "image", "--name=unrelated"],
    ["run", "--label", "--name", "unrelated", "image"],
    ["run", "--unknown", "--name", "unrelated", "image"],
    ["run", "--", "--name", "unrelated", "image"],
    ["run", "--name", "unknown-option-target", "--unknown", "image"],
    ["run", "--name", "named", "image", "--name", "unrelated"],
    ["create", "--name", "created", "--user", "59000:59000", "--cap-drop", "ALL", "--read-only", "--network", "none", "image", "--name=unrelated"],
    ["create", "--name", "restart-created", "--restart", "unless-stopped", "image"],
  ];
  for (const spec of [workspaceSpec, gateSpec, engineSpec]) {
    const rendered = renderCreateArgs(spec, facts);
    if (rendered.kind !== "success") {
      throw new Error("create args refused: " + rendered.message);
    }
    commands.push(rendered.value);
  }
  const network = networkCreateArgs(facts, {
    name: "network-created",
    subnet: "10.213.7.16/28",
    internal: true,
    labels: { "manamurl.managed": "1" },
  });
  if (network.kind !== "success") {
    throw new Error("network args refused: " + network.message);
  }
  commands.push(network.value);
  try {
    for (const args of commands) {
      const result = await changeEngine(target.engine, { args });
      if (result.kind !== "success") {
        throw new Error("command failed: " + args.join(" "));
      }
    }
  } finally {
    await target.cleanup();
  }
});
`,
    );
    expect(run.kind).toBe("success");
    if (run.kind === "success") {
      expect(run.value.exitCode).toBe(0);
    } else {
      throw new Error("probe did not run");
    }
    const rmCalls = engine
      .calls()
      .map((call) => call.argv)
      .filter((argv) => argv[0] === "rm");
    expect(rmCalls).toHaveLength(6);
    expect(rmCalls).toContainEqual(["rm", "named"]);
    expect(rmCalls).toContainEqual(["rm", "created"]);
    expect(rmCalls).toContainEqual(["rm", "workspace-created"]);
    expect(rmCalls).toContainEqual(["rm", "gate-created"]);
    expect(rmCalls).toContainEqual(["rm", "engine-created"]);
    expect(rmCalls).toContainEqual(["rm", "restart-created"]);
    for (const call of rmCalls) {
      expect(call).not.toContain("unrelated");
    }
    const networkRmCalls = engine
      .calls()
      .map((call) => call.argv)
      .filter((argv) => argv[0] === "network" && argv[1] === "rm");
    expect(networkRmCalls).toContainEqual(["network", "rm", "network-created"]);
  } finally {
    engine.remove();
  }
}

async function checkCleanupFailureReporting(): Promise<void> {
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([
      { match: ["version"], answer: { stdout: "podman version 5.0.0\n" } },
      { match: ["run"], answer: {} },
      { match: ["volume", "create"], answer: {} },
      { match: ["rm", "ok"], answer: {} },
      {
        match: ["volume", "rm", "stuck"],
        answer: { exitCode: 125, stderr: "Error: volume stuck is being used\n" },
      },
    ]);
    const e2eUrl = new URL("./e2e-target.ts", import.meta.url).href;
    const engineUrl = new URL("../controller/engine-results/engine.ts", import.meta.url).href;
    const run = await runProbeTest(
      engine,
      `import { test } from "bun:test";
import { existsSync } from "node:fs";
import { openE2eTarget } from ${JSON.stringify(e2eUrl)};
import { changeEngine } from ${JSON.stringify(engineUrl)};
test("cleanup failure", async () => {
  const target = await openE2eTarget("podman@local");
  const home = target.home;
  const container = await changeEngine(target.engine, {
    args: ["run", "--name", "ok", "image"],
  });
  if (container.kind !== "success") {
    throw new Error("container command failed");
  }
  const volume = await changeEngine(target.engine, {
    args: ["volume", "create", "--label", "manamurl.managed=1", "stuck"],
  });
  if (volume.kind !== "success") {
    throw new Error("volume command failed");
  }
  let message = "NO_ERROR";
  try {
    await target.cleanup();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  let secondMessage = "NO_ERROR";
  try {
    await target.cleanup();
  } catch (error) {
    secondMessage = error instanceof Error ? error.message : String(error);
  }
  process.stdout.write("CLEANUP_REPORT:" + JSON.stringify({
    message,
    secondMessage,
    homeExists: existsSync(home),
  }) + "\\n");
});
`,
    );
    expect(run.kind).toBe("success");
    if (run.kind !== "success") {
      throw new Error("probe did not run");
    }
    if (run.value.exitCode !== 0) {
      throw new Error(outputOf(run.value));
    }
    const line = run.value.stdout.split("\n").find((entry) => entry.startsWith("CLEANUP_REPORT:"));
    expect(line).toBeDefined();
    const report = JSON.parse((line ?? "CLEANUP_REPORT:{}").slice("CLEANUP_REPORT:".length)) as {
      message?: string;
      secondMessage?: string;
      homeExists?: boolean;
    };
    expect(report.message).toContain("cleanup failed");
    expect(report.message).toContain("volume stuck");
    expect(report.message).toContain("object_in_use");
    expect(report.message).toContain("volume stuck is being used");
    expect(report.secondMessage).toContain("cleanup failed");
    expect(report.homeExists).toBe(false);
    const removalCalls = engine
      .calls()
      .map((call) => call.argv)
      .filter((argv) => argv.includes("rm"));
    expect(removalCalls).toContainEqual(["rm", "ok"]);
    expect(removalCalls).toContainEqual(["volume", "rm", "stuck"]);
  } finally {
    engine.remove();
  }
}

test("TST-10: a direct target opening requires exactly one name", async () => {
  await expect(openE2eTarget("podman@local,docker@local")).rejects.toThrow(
    "invalid test target: podman@local,docker@local",
  );
});
