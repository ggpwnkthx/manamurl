import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
const fixturesDirectory = join(root, "src/testing/fixtures/typecheck");

async function runTsc(
  arguments_: string[],
  cwd: string,
): Promise<{
  exitCode: number;
  output: string;
}> {
  const process = Bun.spawn(["bun", "x", "tsc", ...arguments_], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(process.stdout).text(),
    new Response(process.stderr).text(),
    process.exited,
  ]);
  return { exitCode, output: `${stdout}${stderr}` };
}

async function runFixture(fixture: string): Promise<{
  exitCode: number;
  output: string;
}> {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-typecheck-"));
  try {
    const configPath = join(directory, "tsconfig.json");
    const config = {
      extends: join(root, "tsconfig.json"),
      include: [join(fixturesDirectory, fixture)],
      exclude: [],
      compilerOptions: {
        typeRoots: [join(root, "node_modules/@types")],
      },
    };
    writeFileSync(configPath, JSON.stringify(config));
    return await runTsc(["--noEmit", "-p", configPath], root);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("TST-28: a value that can be absent fails the type check", async () => {
  const { exitCode, output } = await runFixture("absent.ts");
  expect(exitCode).not.toBe(0);
  expect(output).toContain("absent.ts");
});

test("TST-29: an unchecked index access fails the type check", async () => {
  const { exitCode } = await runFixture("index.ts");
  expect(exitCode).not.toBe(0);
});

test("TST-29: a case that falls through fails the type check", async () => {
  const { output } = await runFixture("fallthrough.ts");
  expect(output).toContain("TS7029");
});

test("TST-29: a method without override fails the type check", async () => {
  const { output } = await runFixture("override.ts");
  expect(output).toContain("TS4114");
});

test("TST-28: the tree passes the type check", async () => {
  const { exitCode } = await runTsc(["--noEmit"], root);
  expect(exitCode).toBe(0);
});
