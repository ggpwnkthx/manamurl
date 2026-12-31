import { beforeAll, expect, test } from "bun:test";
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import packageJson from "../package.json";
import { runProgram } from "../src/testing/run-program";
import { buildProgram, CONTAINER_BUN } from "./build";

const root = resolve(import.meta.dir, "..");
const binaryPath = join(root, "dist/manamurl");

async function runBinary(
  binary: string,
  arguments_: string[],
): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
}> {
  const child = Bun.spawn([binary, ...arguments_], {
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

async function run(arguments_: string[]): Promise<{
  exitCode: number;
  stdout: string;
  stderr: string;
}> {
  return await runBinary(binaryPath, arguments_);
}

// These tests build and start programs. The limit is for a machine under load, not a measurement.
const CHILD_TEST_LIMIT_MS = 30000;

beforeAll(async () => {
  const child = Bun.spawn(["bun", "scripts/build.ts"], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  await child.exited;
}, CHILD_TEST_LIMIT_MS);

test("the build makes dist/manamurl", () => {
  expect(existsSync(binaryPath)).toBe(true);
  accessSync(binaryPath, constants.X_OK);
});

test(
  "--version and -v print the product version",
  async () => {
    for (const argument of ["--version", "-v"]) {
      const result = await run([argument]);
      expect(result.exitCode).toBe(0);
      expect(result.stdout).toBe(`${packageJson.version}\n`);
      expect(result.stderr).toBe("");
    }
  },
  CHILD_TEST_LIMIT_MS,
);

test(
  "the build makes the program for containers",
  async () => {
    const containerPath = join(root, "dist/manamurl-container");
    expect(existsSync(containerPath)).toBe(true);
    accessSync(containerPath, constants.X_OK);
    const result = await runBinary(containerPath, ["nothing"]);
    expect(result.exitCode).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("manamurl: unknown command\n");
  },
  CHILD_TEST_LIMIT_MS,
);

test("the bun of the container program has the version of .bun-version", () => {
  const version = readFileSync(join(root, ".bun-version"), "utf8").trim();
  expect(packageJson.optionalDependencies).toEqual({
    "@oven/bun-linux-aarch64": version,
    "@oven/bun-linux-x64": version,
  });
  const names = Object.values(CONTAINER_BUN).map((path) => path.slice("node_modules/".length));
  expect(names.sort()).toEqual(["@oven/bun-linux-aarch64/bin/bun", "@oven/bun-linux-x64/bin/bun"]);
});

test(
  "an unknown argument gives exit code 2",
  async () => {
    const result = await run(["nothing"]);
    expect(result.exitCode).toBe(2);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("manamurl: unknown command\n");
  },
  CHILD_TEST_LIMIT_MS,
);

test(
  "a compiled program starts the store writer",
  async () => {
    const temporary = mkdtempSync(join(tmpdir(), "manamurl-build-"));
    try {
      const program = join(temporary, "open-store");
      const stateDirectory = join(temporary, "state");
      mkdirSync(stateDirectory);
      expect(await buildProgram("src/testing/fixtures/store/open-store.ts", program)).toBe(0);
      const result = await runProgram([program, stateDirectory], { cwd: "/" });
      expect(result.kind).toBe("success");
      if (result.kind !== "success") {
        return;
      }
      expect(result.value.exitCode).toBe(0);
      expect(result.value.stdout).toBe("stored\n");
    } finally {
      rmSync(temporary, { recursive: true, force: true });
    }
  },
  CHILD_TEST_LIMIT_MS,
);
