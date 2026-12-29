import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import type { FakeAnswer, FakeRule } from "./fake-engine";

function isErrno(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function readRules(path: string): FakeRule[] {
  let contents: string;
  try {
    contents = readFileSync(path, "utf8");
  } catch (error) {
    if (isErrno(error, "ENOENT")) {
      return [];
    }
    throw error;
  }
  const parsed: unknown = JSON.parse(contents);
  if (!Array.isArray(parsed)) {
    throw new Bug("rules.json is not an array");
  }
  return parsed as FakeRule[];
}

function matches(argv: readonly string[], words: readonly string[]): boolean {
  let wordIndex = 0;
  for (const argument of argv) {
    if (wordIndex < words.length && argument === words[wordIndex]) {
      wordIndex += 1;
    }
  }
  return wordIndex === words.length;
}

function reserveUse(directory: string, ruleIndex: number, times: number): boolean {
  for (let slot = 0; slot < times; slot++) {
    const markerPath = join(directory, `used-${ruleIndex}-${slot}`);
    try {
      writeFileSync(markerPath, "", { flag: "wx" });
      return true;
    } catch (error) {
      if (isErrno(error, "EEXIST")) {
        continue;
      }
      throw error;
    }
  }
  return false;
}

function selectAnswer(
  directory: string,
  rules: readonly FakeRule[],
  argv: readonly string[],
): FakeAnswer | undefined {
  for (let index = 0; index < rules.length; index++) {
    const rule = rules[index];
    if (rule === undefined || !matches(argv, rule.match)) {
      continue;
    }
    if (rule.times === undefined) {
      return rule.answer;
    }
    if (rule.times <= 0) {
      continue;
    }
    if (reserveUse(directory, index, rule.times)) {
      return rule.answer;
    }
  }
  return undefined;
}

function writeAnswer(answer: FakeAnswer): void {
  const stdout = answer.stdout ?? "";
  const output =
    answer.cutStdoutAt === undefined ? stdout : stdout.slice(0, Math.max(0, answer.cutStdoutAt));
  if (output !== "") {
    process.stdout.write(output);
  }
  if (answer.stderr !== undefined && answer.stderr !== "") {
    process.stderr.write(answer.stderr);
  }
}

function waitForSignal(): Promise<void> {
  return new Promise((resolve) => {
    const finish = (): void => {
      resolve();
    };
    process.once("SIGTERM", finish);
    process.once("SIGINT", finish);
  });
}

async function main(): Promise<void> {
  const directory = process.argv[2];
  if (directory === undefined) {
    process.stderr.write("fake-engine: missing directory\n");
    process.exitCode = 99;
    return;
  }

  const argv = process.argv.slice(3);
  const rules = readRules(join(directory, "rules.json"));
  const stdin = readFileSync(0).toString("base64");
  appendFileSync(join(directory, "calls.jsonl"), `${JSON.stringify({ argv, stdin })}\n`);

  const answer = selectAnswer(directory, rules, argv);
  if (answer === undefined) {
    process.stderr.write(`fake-engine: no rule for ${argv.join(" ")}\n`);
    process.exitCode = 99;
    return;
  }

  writeAnswer(answer);
  if (answer.hang === true) {
    await waitForSignal();
    return;
  }
  process.exitCode = answer.exitCode ?? 0;
}

await main();
