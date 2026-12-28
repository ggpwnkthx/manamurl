import { beforeAll, expect, test } from "bun:test";
import { accessSync, constants, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import packageJson from "../package.json";

const root = resolve(import.meta.dir, "..");
const binaryPath = join(root, "dist/manamurl");

async function run(arguments_: string[]): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
}> {
  const child = Bun.spawn([binaryPath, ...arguments_], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { exitCode, stdout, stderr };
}

beforeAll(async () => {
  const child = Bun.spawn(["bun", "scripts/build.ts"], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  await child.exited;
});

test("the build makes dist/manamurl", () => {
  expect(existsSync(binaryPath)).toBe(true);
  accessSync(binaryPath, constants.X_OK);
});

test("--version and -v print the product version", async () => {
  for (const argument of ["--version", "-v"]) {
    const result = await run([argument]);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe(`${packageJson.version}\n`);
    expect(result.stderr).toBe("");
  }
});

test("an unknown argument gives exit code 2", async () => {
  const result = await run(["nothing"]);
  expect(result.exitCode).toBe(2);
  expect(result.stdout).toBe("");
  expect(result.stderr).toBe("manamurl: unknown command\n");
});
