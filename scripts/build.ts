import { resolve } from "node:path";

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

if (import.meta.main) {
  process.exit(await buildProgram("src/cli/main.ts", "dist/manamurl"));
}
