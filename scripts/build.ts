import { resolve } from "node:path";
import { Bug } from "../src/shared/bug";

const root = resolve(import.meta.dir, "..");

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
  const child = Bun.spawn(
    [
      "bun",
      "build",
      "--compile",
      "--target=bun-linux-" + processor,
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
