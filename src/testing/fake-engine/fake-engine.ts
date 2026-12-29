import { readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Bug } from "../../shared/bug";

export type FakeAnswer = {
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  hang?: true;
  cutStdoutAt?: number;
};

export type FakeRule = {
  match: readonly string[];
  times?: number;
  answer: FakeAnswer;
};

export interface FakeEngine {
  readonly program: string;
  setRules(rules: FakeRule[]): void;
  calls(): { argv: string[]; stdin: string }[];
  remove(): void;
}

function isErrno(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function quoteForShell(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function clearUsedMarkers(directory: string): void {
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch (error) {
    if (isErrno(error, "ENOENT")) {
      return;
    }
    throw error;
  }
  for (const entry of entries) {
    if (entry.startsWith("used-")) {
      unlinkSync(join(directory, entry));
    }
  }
}

function readCalls(path: string): { argv: string[]; stdin: string }[] {
  let contents: string;
  try {
    contents = readFileSync(path, "utf8");
  } catch (error) {
    if (isErrno(error, "ENOENT")) {
      return [];
    }
    throw error;
  }
  return contents
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => {
      const parsed = JSON.parse(line) as { argv?: unknown; stdin?: unknown };
      if (
        !Array.isArray(parsed.argv) ||
        !parsed.argv.every((value) => typeof value === "string") ||
        typeof parsed.stdin !== "string"
      ) {
        throw new Bug("calls.jsonl has an unreadable line");
      }
      return { argv: parsed.argv, stdin: parsed.stdin };
    });
}

export async function makeFakeEngine(kind: "podman" | "docker"): Promise<FakeEngine> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-fake-engine-"));
  const mainPath = resolve(import.meta.dir, "main.ts");
  const script = `#!/bin/sh\nexec ${quoteForShell(process.execPath)} ${quoteForShell(mainPath)} ${quoteForShell(directory)} "$@"\n`;
  const program = join(directory, kind);
  await writeFile(program, script, { mode: 0o755 });
  await chmod(program, 0o755);
  const rulesPath = join(directory, "rules.json");
  const callsPath = join(directory, "calls.jsonl");

  return {
    program,
    setRules(rules: FakeRule[]): void {
      clearUsedMarkers(directory);
      const temporaryPath = join(directory, "rules.json.tmp");
      writeFileSync(temporaryPath, JSON.stringify(rules));
      renameSync(temporaryPath, rulesPath);
    },
    calls(): { argv: string[]; stdin: string }[] {
      return readCalls(callsPath);
    },
    remove(): void {
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
