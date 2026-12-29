import { afterAll, beforeAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";
import { setUpIsolation, tearDownIsolation } from "./isolation";

const root = resolve(import.meta.dir, "../..");

interface ChildRun {
  readonly directory: string;
  readonly exitCode: number;
  readonly reportPath: string;
}

let childRun: ChildRun | undefined;

beforeAll(async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-isolation-test-"));
  const homeDirectory = join(directory, "home");
  mkdirSync(homeDirectory, { recursive: true });
  writeFileSync(
    join(homeDirectory, ".gitconfig"),
    "[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = /bin/false\n",
  );
  const reportPath = join(directory, "report.txt");
  const child = Bun.spawn(["bun", "test", "src/testing/fixtures/isolation"], {
    cwd: root,
    env: { ...process.env, HOME: homeDirectory, ISOLATION_REPORT: reportPath },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [exitCode] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  childRun = { directory, exitCode, reportPath };
});

afterAll(() => {
  if (childRun !== undefined) {
    rmSync(childRun.directory, { recursive: true, force: true });
  }
});

const ENVIRONMENT_NAMES = [
  "HOME",
  "MANAMURL_HOME",
  "PATH",
  "XDG_RUNTIME_DIR",
  "GIT_CONFIG_GLOBAL",
  "GIT_CONFIG_SYSTEM",
  "XDG_CONFIG_HOME",
  "XDG_STATE_HOME",
  "XDG_DATA_HOME",
] as const;

function snapshotEnvironment(): Map<string, string | undefined> {
  const snapshot = new Map<string, string | undefined>();
  for (const name of ENVIRONMENT_NAMES) {
    snapshot.set(name, process.env[name]);
  }
  return snapshot;
}

function restoreEnvironment(snapshot: Map<string, string | undefined>): void {
  for (const [name, value] of snapshot) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
}

test("TST-2 TST-3: MANAMURL_HOME is a temporary directory of this file", () => {
  const manamurlHome = process.env.MANAMURL_HOME ?? "";
  expect(manamurlHome).not.toBe("");
  expect(existsSync(manamurlHome)).toBe(true);
  const isolationDirectory = dirname(manamurlHome);
  expect(basename(isolationDirectory).startsWith("manamurl-test-")).toBe(true);
});

test("TST-36: the home directory is temporary", async () => {
  const manamurlHome = process.env.MANAMURL_HOME ?? "";
  const isolationDirectory = dirname(manamurlHome);
  expect(basename(isolationDirectory).startsWith("manamurl-test-")).toBe(true);
  const home = process.env.HOME ?? "";
  expect(home.startsWith(`${isolationDirectory}${sep}`)).toBe(true);
  const child = Bun.spawn(["bun", "-e", 'console.log(require("node:os").homedir())'], {
    env: process.env,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [output, exitCode] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  expect(exitCode).toBe(0);
  expect(output.trim().startsWith(`${isolationDirectory}${sep}`)).toBe(true);
});

test("TST-37: a personal git configuration has no effect", () => {
  const run = childRun;
  expect(run).toBeDefined();
  expect(run?.exitCode).toBe(0);
});

test("TST-5: the run removes its directory", () => {
  const run = childRun;
  expect(run).toBeDefined();
  if (run === undefined) {
    return;
  }
  const reportedPath = readFileSync(run.reportPath, "utf8").trim();
  expect(reportedPath).toContain("manamurl-test-");
  expect(existsSync(reportedPath)).toBe(false);
});

test("TST-10: the real environment is kept before the isolation", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-isolation-probe-"));
  const probePath = join(directory, "probe.test.ts");
  const moduleUrl = new URL("./isolation.ts", import.meta.url).href;
  writeFileSync(
    probePath,
    `import { test } from "bun:test";
import { realEnvironment, setUpIsolation, tearDownIsolation } from ${JSON.stringify(moduleUrl)};
test("probe", () => {
  const isolatedDirectory = setUpIsolation();
  const report = { realHome: realEnvironment.HOME, isolatedHome: process.env.HOME };
  tearDownIsolation(isolatedDirectory);
  process.stdout.write("REPORT:" + JSON.stringify(report) + "\\n");
});
`,
  );
  try {
    const child = Bun.spawn(["bun", "test", probePath], {
      cwd: root,
      env: { ...process.env, HOME: "/a" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(exitCode, stderr).toBe(0);
    const line = stdout.split("\n").find((entry) => entry.startsWith("REPORT:"));
    expect(line).toBeDefined();
    const report = JSON.parse((line ?? "REPORT:{}").slice("REPORT:".length)) as {
      realHome?: unknown;
      isolatedHome?: unknown;
    };
    expect(report.realHome).toBe("/a");
    expect(report.isolatedHome).not.toBe("/a");
    expect(typeof report.isolatedHome).toBe("string");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("TST-1 TST-6: a call of an engine is recorded and fails the file", async () => {
  const environment = snapshotEnvironment();
  const secondDirectory = setUpIsolation();
  try {
    const child = Bun.spawn(["podman", "ps"], {
      env: process.env,
      stdout: "ignore",
      stderr: "ignore",
    });
    expect(await child.exited).toBe(127);
    const logPath = join(secondDirectory, "engine-calls.log");
    expect(existsSync(logPath)).toBe(true);
    const firstLine = readFileSync(logPath, "utf8").split("\n")[0] ?? "";
    expect(firstLine).toContain("ps");
    let message = "";
    try {
      tearDownIsolation(secondDirectory);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain(firstLine);
  } finally {
    restoreEnvironment(environment);
    rmSync(secondDirectory, { recursive: true, force: true });
  }
});
