import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { Bug } from "../src/shared/bug";

const root = resolve(import.meta.dir, "..");

// The compiler copies a bun into the program. The installed one can come from a package manager, with a loader
// or libraries that are only on that machine. The packages of bun.lock run in the images (Q-204).
export const CONTAINER_BUN = {
  x64: "node_modules/@oven/bun-linux-x64/bin/bun",
  arm64: "node_modules/@oven/bun-linux-aarch64/bin/bun",
} as const;

export async function buildProgram(entry: string, outfile: string): Promise<number> {
  const child = Bun.spawn(
    [
      "bun",
      "build",
      "--compile",
      "--root",
      "src",
      entry,
      "src/controller/store/writer-worker.ts",
      "--outfile",
      outfile,
    ],
    {
      cwd: root,
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  return child.exited;
}

function containerProcessor(): "x64" | "arm64" {
  if (process.arch === "x64" || process.arch === "arm64") {
    return process.arch;
  }
  throw new Bug(`the processor ${process.arch} has no container program`);
}

export async function buildContainerProgram(processor: "x64" | "arm64"): Promise<number> {
  const containerBun = resolve(root, CONTAINER_BUN[processor]);
  if (!existsSync(containerBun)) {
    console.error(`${CONTAINER_BUN[processor]} is absent: run bun install`);
    return 1;
  }
  const child = Bun.spawn(
    [
      "bun",
      "build",
      "--compile",
      "--target=bun-linux-" + processor,
      `--compile-executable-path=${containerBun}`,
      "src/container/main.ts",
      "--outfile",
      "dist/manamurl-container",
    ],
    {
      cwd: root,
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  return child.exited;
}

if (import.meta.main) {
  const programCode = await buildProgram("src/cli/main.ts", "dist/manamurl");
  if (programCode !== 0) {
    process.exit(programCode);
  }
  process.exit(await buildContainerProgram(containerProcessor()));
}
