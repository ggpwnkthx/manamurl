import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { InputField } from "./input-field";
import { appendRecord, readRecord } from "./record";

const DEFAULT_HOME = "/home/agent/.scripted";
const RECORD_FILE = "record.jsonl";
const UPDATE_FILE = "updated";
const MAX_OUTPUT_TEXT = 1000;

type HookEvent =
  | { event: "ready"; at: number }
  | { event: "turn-start"; at: number }
  | { event: "turn-end"; at: number; background: number; text: string }
  | { event: "prompt-open"; at: number; prompt: string; text: string }
  | { event: "prompt-answer"; at: number; prompt: string };

type InputMode = "field" | "command" | "ask";

function commandLineArguments(): string[] {
  try {
    const raw = readFileSync("/proc/self/cmdline", "utf8").split("\0");
    while (raw.length > 0 && raw[raw.length - 1] === "") {
      raw.pop();
    }
    if (raw[1] === process.argv[1] && process.argv[1] === import.meta.path) {
      return raw.slice(2);
    }
    return raw.slice(1);
  } catch (error) {
    if (error instanceof Error) {
      return process.argv.slice(2);
    }
    throw error;
  }
}

const argv = commandLineArguments();
const separatorIndex = argv.indexOf("--");
const optionArgs = separatorIndex >= 0 ? argv.slice(0, separatorIndex) : argv;
const promptArgs = separatorIndex >= 0 ? argv.slice(separatorIndex + 1) : [];
const continueFlag = optionArgs.includes("--continue");
const initialPrompt = promptArgs.length > 0 ? promptArgs[promptArgs.length - 1] : undefined;

const scriptedHome =
  process.env.SCRIPTED_HOME !== undefined && process.env.SCRIPTED_HOME !== ""
    ? process.env.SCRIPTED_HOME
    : DEFAULT_HOME;
mkdirSync(scriptedHome, { recursive: true });
if (process.env.SCRIPTED_UPDATE !== "off") {
  writeFileSync(join(scriptedHome, UPDATE_FILE), "");
}
const recordPath = join(scriptedHome, RECORD_FILE);

let promptNumber = 0;
if (continueFlag) {
  if (!existsSync(recordPath)) {
    process.exit(1);
  }
  const existing = readRecord(recordPath);
  if (existing.length === 0) {
    process.exit(1);
  }
  for (const line of existing) {
    if (line.n > promptNumber) {
      promptNumber = line.n;
    }
  }
}

const inputField = new InputField();
const pendingPrompts: string[] = [];
let inputMode: InputMode = "field";
let promptWaiter: (() => void) | undefined;
let askResolver: ((key: string | undefined) => void) | undefined;
let currentCommandKill: (() => void) | undefined;
let turnInterrupted = false;
let turnOutput = "";
let askCounter = 0;
let currentPromptNumber = 0;

function sendHook(payload: HookEvent): void {
  spawnSync("manamurl", ["hook"], {
    input: `${JSON.stringify(payload)}\n`,
    encoding: "utf8",
    timeout: 5000,
  });
}

function emit(text: string): void {
  process.stdout.write(text);
  turnOutput += text;
  const now = Date.now();
  appendRecord(recordPath, {
    at: now,
    type: "output",
    n: currentPromptNumber,
    text,
  });
}

function writeShow(): void {
  process.stdout.write(`\r${inputField.show()}`);
}

function countGroupProcesses(pgid: number): number {
  if (!existsSync("/proc")) {
    return 0;
  }
  let count = 0;
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) {
      continue;
    }
    let stat: string;
    try {
      stat = readFileSync(`/proc/${entry}/stat`, "utf8");
    } catch (error) {
      if (error instanceof Error) {
        continue;
      }
      throw error;
    }
    const closeParen = stat.lastIndexOf(")");
    if (closeParen < 0) {
      continue;
    }
    const fields = stat.slice(closeParen + 2).split(" ");
    const state = fields[0];
    const pgrp = Number.parseInt(fields[2] ?? "", 10);
    if (pgrp === pgid && state !== "Z" && state !== "X") {
      count++;
    }
  }
  return count;
}

function countRunning(pgids: number[]): number {
  let count = 0;
  for (const pgid of pgids) {
    count += countGroupProcesses(pgid);
  }
  return count;
}

function runCommand(command: string, pgids: number[]): Promise<{ output: string }> {
  return new Promise((resolve) => {
    let output = "";
    let finalized = false;
    let closed = false;
    let shellExited = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const child = spawn("sh", ["-c", command], {
      cwd: process.cwd(),
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    });
    const pgid = child.pid;
    if (pgid !== undefined) {
      pgids.push(pgid);
    }
    const finish = () => {
      if (finalized) {
        return;
      }
      finalized = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      currentCommandKill = undefined;
      resolve({ output });
    };
    const onData = (chunk: Buffer | string) => {
      const text = typeof chunk === "string" ? chunk : chunk.toString();
      output += text;
      emit(text);
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.on("error", (error) => {
      const text = `scripted harness command failed: ${error.message}\n`;
      output += text;
      emit(text);
      finish();
    });
    child.on("exit", () => {
      shellExited = true;
      const alive = pgid === undefined ? 0 : countGroupProcesses(pgid);
      if (alive > 0) {
        timer = setTimeout(() => {
          child.stdout?.destroy();
          child.stderr?.destroy();
          finish();
        }, 25);
      } else if (closed) {
        finish();
      }
    });
    child.on("close", () => {
      closed = true;
      if (shellExited) {
        finish();
      }
    });
    currentCommandKill = () => {
      if (pgid !== undefined) {
        try {
          process.kill(-pgid, "SIGINT");
        } catch {
          process.kill(pgid, "SIGINT");
        }
      } else {
        child.kill("SIGINT");
      }
    };
  });
}

function readOneKey(): Promise<string | undefined> {
  return new Promise((resolve) => {
    inputMode = "ask";
    askResolver = (key) => {
      inputMode = "command";
      resolve(key);
    };
  });
}

async function runTurn(promptText: string, n: number): Promise<void> {
  currentPromptNumber = n;
  turnOutput = "";
  turnInterrupted = false;
  const pgids: number[] = [];
  appendRecord(recordPath, { at: Date.now(), type: "prompt", n, text: promptText });
  appendRecord(recordPath, { at: Date.now(), type: "turn-start", n });
  sendHook({ event: "turn-start", at: Date.now() });
  const lines = promptText.split(/\r?\n/);
  for (const line of lines) {
    if (turnInterrupted) {
      break;
    }
    if (line.startsWith("$ ")) {
      const rest = line.slice(2);
      if (rest === "!exit" || rest.startsWith("!exit ")) {
        const codeText = rest.slice(5).trim();
        const code = Number.parseInt(codeText, 10);
        process.exit(Number.isNaN(code) ? 0 : code);
      }
      if (rest === "!ask" || rest.startsWith("!ask ")) {
        const question = rest.startsWith("!ask ") ? rest.slice(5) : "";
        askCounter++;
        const promptId = `prompt-${askCounter}`;
        emit(`? ${question} [y/n]\n`);
        sendHook({ event: "prompt-open", at: Date.now(), prompt: promptId, text: question });
        const key = await readOneKey();
        if (key === undefined) {
          turnInterrupted = true;
          break;
        }
        sendHook({ event: "prompt-answer", at: Date.now(), prompt: promptId });
        emit(`answer: ${key}\n`);
        continue;
      }
      if (turnInterrupted) {
        break;
      }
      await runCommand(rest, pgids);
      continue;
    }
    emit(`${line}\n`);
  }
  const background = countRunning(pgids);
  const text = turnOutput.slice(-MAX_OUTPUT_TEXT);
  sendHook({ event: "turn-end", at: Date.now(), background, text });
  appendRecord(recordPath, {
    at: Date.now(),
    type: "turn-end",
    n,
    background,
    text,
  });
  process.stdout.write(`MANAMURL-SCRIPTED-DONE ${n}\n`);
}

function nextPrompt(): Promise<string> {
  const ready = pendingPrompts.shift();
  if (ready !== undefined) {
    return Promise.resolve(ready);
  }
  return new Promise((resolve) => {
    const wake = () => {
      const item = pendingPrompts.shift();
      if (item !== undefined) {
        promptWaiter = undefined;
        resolve(item);
      }
    };
    promptWaiter = wake;
  });
}

process.stdout.write("\x1b[?2004h");
if (process.stdin.isTTY && typeof process.stdin.setRawMode === "function") {
  process.stdin.setRawMode(true);
}
process.stdin.resume();
process.stdin.on("data", (chunk: Uint8Array | string) => {
  const bytes = typeof chunk === "string" ? new TextEncoder().encode(chunk) : new Uint8Array(chunk);
  if (inputMode === "ask") {
    if (bytes.length === 0 || askResolver === undefined) {
      return;
    }
    const resolver = askResolver;
    askResolver = undefined;
    inputMode = "command";
    if (bytes.includes(0x03)) {
      turnInterrupted = true;
      resolver(undefined);
      return;
    }
    resolver(String.fromCharCode(bytes[0] ?? 13));
    return;
  }
  if (inputMode === "command") {
    const hasInterrupt = bytes.includes(0x03);
    if (hasInterrupt) {
      turnInterrupted = true;
      currentCommandKill?.();
    }
    const remaining = hasInterrupt ? bytes.filter((byte) => byte !== 0x03) : bytes;
    if (remaining.length > 0) {
      const result = inputField.feed(remaining);
      for (const prompt of result.submitted) {
        pendingPrompts.push(prompt);
      }
      if (result.submitted.length > 0) {
        promptWaiter?.();
      }
      writeShow();
    }
    return;
  }
  const result = inputField.feed(bytes);
  if (result.interrupted) {
    writeShow();
    return;
  }
  for (const prompt of result.submitted) {
    pendingPrompts.push(prompt);
  }
  if (result.submitted.length > 0) {
    promptWaiter?.();
  } else {
    writeShow();
  }
});
process.stdin.on("end", () => {
  process.exit(0);
});

async function main(): Promise<void> {
  sendHook({ event: "ready", at: Date.now() });
  let nextNumber = promptNumber + 1;
  if (initialPrompt !== undefined) {
    inputMode = "command";
    await runTurn(initialPrompt, nextNumber);
    nextNumber++;
  }
  while (true) {
    inputMode = "field";
    writeShow();
    const prompt = await nextPrompt();
    inputMode = "command";
    await runTurn(prompt, nextNumber);
    nextNumber++;
  }
}

void main();
