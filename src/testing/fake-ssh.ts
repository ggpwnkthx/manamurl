import { readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../shared/bug";

type FakeSshAction =
  | { kind: "answer"; stdout: string; exitCode: number }
  | { kind: "refuse"; stderr: string }
  | { kind: "hang" }
  | { kind: "ask"; question: string };

export type FakeSsh = {
  directory: string;
  lines(): string[][];
  setAction(a: FakeSshAction, times?: number): void;
  remove(): Promise<void>;
};

function isErrno(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function clearUsedMarkers(directory: string): void {
  for (const entry of readdirSync(directory)) {
    if (entry.startsWith("used-")) {
      unlinkSync(join(directory, entry));
    }
  }
}

function readLines(path: string): string[][] {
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
      const parsed: unknown = JSON.parse(line);
      if (!Array.isArray(parsed) || !parsed.every((value) => typeof value === "string")) {
        throw new Bug("fake-ssh calls have an unreadable line");
      }
      return parsed;
    });
}

function programText(directory: string): string {
  return `#!${process.execPath}
import {
  appendFileSync,
  closeSync,
  openSync,
  readFileSync,
  readSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";

const directory = ${JSON.stringify(directory)};
const argv = process.argv.slice(2);
appendFileSync(join(directory, "calls.jsonl"), JSON.stringify(argv) + "\\n");

function readRule() {
  let text;
  try {
    text = readFileSync(join(directory, "action.json"), "utf8");
  } catch (error) {
    if (error && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  return JSON.parse(text);
}

function reserve(rule) {
  if (rule.times === undefined) {
    return true;
  }
  for (let slot = 0; slot < rule.times; slot++) {
    const marker = join(directory, "used-" + String(slot));
    try {
      writeFileSync(marker, "", { flag: "wx" });
      return true;
    } catch (error) {
      if (error && error.code === "EEXIST") {
        continue;
      }
      throw error;
    }
  }
  return false;
}

const rule = readRule();
if (rule === undefined || !reserve(rule)) {
  process.stderr.write("fake-ssh: no action\\n");
  process.exitCode = 99;
} else {
  const action = rule.action;
  if (action.kind === "answer") {
    if (action.stdout !== "") {
      process.stdout.write(action.stdout);
    }
    process.exitCode = action.exitCode;
  } else if (action.kind === "refuse") {
    process.stderr.write(action.stderr);
    process.exitCode = 255;
  } else if (action.kind === "hang") {
    setInterval(function () {}, 60000);
    await new Promise(function () {});
  } else if (action.kind === "ask") {
    const fd = openSync("/dev/tty", "r+");
    try {
      writeSync(fd, action.question);
      const byte = Buffer.alloc(1);
      for (;;) {
        const read = readSync(fd, byte, 0, 1, null);
        if (read === 0 || byte[0] === 10) {
          break;
        }
      }
    } finally {
      closeSync(fd);
    }
    process.exitCode = 0;
  } else {
    process.stderr.write("fake-ssh: unknown action\\n");
    process.exitCode = 98;
  }
}
`;
}

export async function makeFakeSsh(): Promise<FakeSsh> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-fake-ssh-"));
  const program = join(directory, "ssh");
  await writeFile(program, programText(directory), { mode: 0o755 });
  await chmod(program, 0o755);
  const callsPath = join(directory, "calls.jsonl");
  const actionPath = join(directory, "action.json");

  return {
    directory,
    lines(): string[][] {
      return readLines(callsPath);
    },
    setAction(action: FakeSshAction, times?: number): void {
      clearUsedMarkers(directory);
      const rule = times === undefined ? { action } : { action, times };
      const temporaryPath = join(directory, "action.json.tmp");
      writeFileSync(temporaryPath, JSON.stringify(rule));
      renameSync(temporaryPath, actionPath);
    },
    async remove(): Promise<void> {
      await rm(directory, { recursive: true, force: true });
    },
  };
}
