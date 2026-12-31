import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runProgram } from "./run-program";

const root = resolve(import.meta.dir, "..", "..");

export async function runCli(
  args: string[],
  options?: {
    home?: string;
    stdin?: string;
    cwd?: string;
    env?: Record<string, string>;
    timeoutMs?: number;
  },
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const temporaryHome = options?.home === undefined;
  const home = options?.home ?? mkdtempSync(join(tmpdir(), "manamurl-cli-"));
  try {
    const result = await runProgram(["bun", join(root, "src/cli/main.ts"), ...args], {
      env: { ...options?.env, MANAMURL_HOME: home },
      ...(options?.stdin === undefined ? {} : { stdin: options.stdin }),
      cwd: options?.cwd ?? root,
      ...(options?.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
    });
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    return result.value;
  } finally {
    if (temporaryHome) {
      rmSync(home, { recursive: true, force: true });
    }
  }
}
