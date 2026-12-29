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

test("TST-10: a direct target opening requires exactly one name", async () => {
  await expect(openE2eTarget("podman@local,docker@local")).rejects.toThrow(
    "invalid test target: podman@local,docker@local",
  );
});
