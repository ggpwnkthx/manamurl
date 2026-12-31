import { expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { realEnvironment } from "../isolation";
import { readRecord } from "./record";

const mainPath = join(import.meta.dir, "main.ts");

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function startHarness(options: {
  args: string[];
  cwd: string;
  env: Record<string, string | undefined>;
}) {
  const decoder = new TextDecoder();
  let output = "";
  let exitCode: number | null = null;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of [...listeners]) {
      listener();
    }
  };
  const proc = Bun.spawn(["bun", mainPath, ...options.args], {
    cwd: options.cwd,
    env: options.env,
    terminal: {
      cols: 120,
      rows: 40,
      data(_terminal, data) {
        output += decoder.decode(data, { stream: true });
        notify();
      },
    },
  });
  const terminal = proc.terminal;
  if (terminal === undefined) {
    throw new Error("the scripted harness has no terminal");
  }
  void proc.exited.then((code) => {
    exitCode = code;
    notify();
  });

  function waitFor(
    predicate: () => boolean,
    description: string,
    timeoutMs: number,
  ): Promise<void> {
    if (predicate()) {
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const cleanup = () => {
        listeners.delete(listener);
        if (timer !== undefined) {
          clearTimeout(timer);
        }
      };
      const listener = () => {
        if (predicate()) {
          cleanup();
          resolve();
        } else if (exitCode !== null) {
          cleanup();
          reject(
            new Error(
              `harness exited with ${exitCode} before ${description}; output: ${JSON.stringify(output)}`,
            ),
          );
        }
      };
      listeners.add(listener);
      timer = setTimeout(() => {
        cleanup();
        reject(
          new Error(`timed out waiting for ${description}; output: ${JSON.stringify(output)}`),
        );
      }, timeoutMs);
    });
  }

  return {
    proc,
    terminal,
    get output(): string {
      return output;
    },
    write(text: string): void {
      terminal.write(text);
    },
    waitForText(text: string, timeoutMs = 10000): Promise<void> {
      return waitFor(() => output.includes(text), `text ${JSON.stringify(text)}`, timeoutMs);
    },
    waitFor(predicate: () => boolean, description: string, timeoutMs = 10000): Promise<void> {
      return waitFor(predicate, description, timeoutMs);
    },
    waitForExit(timeoutMs = 10000): Promise<number> {
      return withTimeout(proc.exited, timeoutMs, `exit; output: ${JSON.stringify(output)}`);
    },
    async stop(): Promise<void> {
      if (proc.exitCode === null) {
        proc.kill("SIGKILL");
      }
      await withTimeout(proc.exited, 2000, "stop").catch((error: unknown) => {
        void error;
      });
      if (!terminal.closed) {
        terminal.close();
      }
    },
  };
}

function environment(
  extra: Record<string, string | undefined>,
): Record<string, string | undefined> {
  return { ...process.env, ...realEnvironment, ...extra };
}

function readHookEvents(path: string): Array<Record<string, unknown>> {
  if (!existsSync(path)) {
    return [];
  }
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

test("the scripted harness runs only the lines with a dollar sign", async () => {
  const directory = mkdtempSync(join(tmpdir(), "scripted-harness-"));
  const home = join(directory, "home");
  const work = join(directory, "work");
  mkdirSync(home);
  mkdirSync(work);
  writeFileSync(join(work, "x"), "keep");
  try {
    const harness = startHarness({
      args: ["--", "$ echo hi\nrm x"],
      cwd: work,
      env: environment({ SCRIPTED_HOME: home }),
    });
    try {
      await harness.waitForText("MANAMURL-SCRIPTED-DONE 1");
      expect(harness.output).toContain("hi");
      expect(harness.output).toContain("rm x");
      expect(existsSync(join(work, "x"))).toBe(true);
    } finally {
      await harness.stop();
    }

    const runningHome = join(directory, "running-home");
    const runningWork = join(directory, "running-work");
    mkdirSync(runningHome);
    mkdirSync(runningWork);
    const running = startHarness({
      args: ["--", "$ echo started; while [ ! -f release ]; do sleep 0.01; done; echo first-done"],
      cwd: runningWork,
      env: environment({ SCRIPTED_HOME: runningHome }),
    });
    try {
      await running.waitForText("started");
      running.write("$ echo second-line\r");
      await running.waitForText("$ echo second-line");
      running.write("\r");
      await running.waitFor(
        () => running.output.split("scripted> ").length - 1 >= 2,
        "the submitted input field",
      );
      writeFileSync(join(runningWork, "release"), "");
      await running.waitForText("MANAMURL-SCRIPTED-DONE 2");
      const done1 = running.output.indexOf("MANAMURL-SCRIPTED-DONE 1");
      const done2 = running.output.indexOf("MANAMURL-SCRIPTED-DONE 2");
      expect(done1).toBeGreaterThanOrEqual(0);
      expect(done2).toBeGreaterThan(done1);
      expect(running.output.slice(done1 + "MANAMURL-SCRIPTED-DONE 1".length, done2)).toContain(
        "second-line",
      );
      const prompts = readRecord(join(runningHome, "record.jsonl")).filter(
        (line) => line.type === "prompt",
      );
      expect(prompts).toHaveLength(2);
      expect(prompts[1]?.text).toBe("$ echo second-line");
    } finally {
      writeFileSync(join(runningWork, "release"), "");
      await running.stop();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a pasted text and Enter are the next prompt", async () => {
  const directory = mkdtempSync(join(tmpdir(), "scripted-harness-"));
  const home = join(directory, "home");
  const work = join(directory, "work");
  mkdirSync(home);
  mkdirSync(work);
  const recordPath = join(home, "record.jsonl");
  const harness = startHarness({
    args: ["--", "$ true"],
    cwd: work,
    env: environment({ SCRIPTED_HOME: home }),
  });
  try {
    await harness.waitForText("MANAMURL-SCRIPTED-DONE 1");
    harness.write("\x1b[200~$ echo a\n$ echo b\x1b[201~");
    await harness.waitForText("$ echo b");
    const before = readRecord(recordPath).filter((line) => line.type === "prompt");
    expect(before).toHaveLength(1);
    harness.write("\r");
    await harness.waitForText("MANAMURL-SCRIPTED-DONE 2");
    const after = readRecord(recordPath).filter((line) => line.type === "prompt");
    expect(after).toHaveLength(2);
    expect(after[1]?.text).toBe("$ echo a\n$ echo b");
  } finally {
    await harness.stop();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("the harness continues its count from the record", async () => {
  const directory = mkdtempSync(join(tmpdir(), "scripted-harness-"));
  const home = join(directory, "home");
  const work = join(directory, "work");
  mkdirSync(home);
  mkdirSync(work);
  try {
    const first = startHarness({
      args: ["--", "$ true"],
      cwd: work,
      env: environment({ SCRIPTED_HOME: home }),
    });
    try {
      await first.waitForText("MANAMURL-SCRIPTED-DONE 1");
      first.write("$ true\r$ !exit 0\r\r");
      expect(await first.waitForExit()).toBe(0);
    } finally {
      await first.stop();
    }
    const continued = startHarness({
      args: ["--continue", "--", "$ echo again"],
      cwd: work,
      env: environment({ SCRIPTED_HOME: home }),
    });
    try {
      await continued.waitForText("MANAMURL-SCRIPTED-DONE 3");
    } finally {
      await continued.stop();
    }
    const emptyHome = join(directory, "empty");
    mkdirSync(emptyHome);
    const missing = startHarness({
      args: ["--continue"],
      cwd: work,
      env: environment({ SCRIPTED_HOME: emptyHome }),
    });
    try {
      expect(await missing.waitForExit()).toBe(1);
    } finally {
      await missing.stop();
    }
    const argumentHome = join(directory, "argument-home");
    mkdirSync(argumentHome);
    const argument = startHarness({
      args: ["--", "--continue"],
      cwd: work,
      env: environment({ SCRIPTED_HOME: argumentHome }),
    });
    try {
      await argument.waitForText("MANAMURL-SCRIPTED-DONE 1");
      expect(argument.output).toContain("--continue");
      const prompts = readRecord(join(argumentHome, "record.jsonl")).filter(
        (line) => line.type === "prompt",
      );
      expect(prompts).toHaveLength(1);
      expect(prompts[0]?.text).toBe("--continue");
    } finally {
      await argument.stop();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("each turn gives its events in sequence", async () => {
  const directory = mkdtempSync(join(tmpdir(), "scripted-harness-"));
  const work = join(directory, "work");
  const bin = join(directory, "bin");
  mkdirSync(work);
  mkdirSync(bin);
  const manamurl = join(bin, "manamurl");
  writeFileSync(manamurl, '#!/bin/sh\ncat >> "$SCRIPTED_HOOK_LOG"\n');
  chmodSync(manamurl, 0o755);
  const base = environment({});
  const basePath = base.PATH ?? "";
  try {
    const hook1 = join(directory, "hooks-1.jsonl");
    const home1 = join(directory, "home-1");
    mkdirSync(home1);
    const first = startHarness({
      args: ["--", "$ true"],
      cwd: work,
      env: {
        ...base,
        PATH: `${bin}:${basePath}`,
        SCRIPTED_HOME: home1,
        SCRIPTED_HOOK_LOG: hook1,
      },
    });
    try {
      await first.waitForText("MANAMURL-SCRIPTED-DONE 1");
      const events = readHookEvents(hook1);
      expect(events.map((event) => event.event)).toEqual(["ready", "turn-start", "turn-end"]);
    } finally {
      await first.stop();
    }
    const hook2 = join(directory, "hooks-2.jsonl");
    const home2 = join(directory, "home-2");
    mkdirSync(home2);
    const second = startHarness({
      args: ["--", "$ !ask go"],
      cwd: work,
      env: {
        ...base,
        PATH: `${bin}:${basePath}`,
        SCRIPTED_HOME: home2,
        SCRIPTED_HOOK_LOG: hook2,
      },
    });
    try {
      await second.waitForText("? go [y/n]");
      second.write("y");
      await second.waitForText("MANAMURL-SCRIPTED-DONE 1");
      expect(second.output).toContain("answer: y");
      const events = readHookEvents(hook2);
      const openIndex = events.findIndex((event) => event.event === "prompt-open");
      const answerIndex = events.findIndex((event) => event.event === "prompt-answer");
      expect(openIndex).toBeGreaterThanOrEqual(0);
      expect(answerIndex).toBeGreaterThan(openIndex);
      const open = events[openIndex];
      const answer = events[answerIndex];
      expect(open?.text).toBe("go");
      expect(typeof open?.prompt).toBe("string");
      expect(answer?.prompt).toBe(open?.prompt);
    } finally {
      await second.stop();
    }
    const hook3 = join(directory, "hooks-3.jsonl");
    const home3 = join(directory, "home-3");
    mkdirSync(home3);
    const interrupted = startHarness({
      args: ["--", "$ !ask stop"],
      cwd: work,
      env: {
        ...base,
        PATH: `${bin}:${basePath}`,
        SCRIPTED_HOME: home3,
        SCRIPTED_HOOK_LOG: hook3,
      },
    });
    try {
      await interrupted.waitForText("? stop [y/n]");
      interrupted.write("\x03");
      await interrupted.waitForText("MANAMURL-SCRIPTED-DONE 1");
      expect(interrupted.output).not.toContain("answer:");
      const events = readHookEvents(hook3);
      const openIndex = events.findIndex((event) => event.event === "prompt-open");
      expect(openIndex).toBeGreaterThanOrEqual(0);
      expect(events[openIndex]?.text).toBe("stop");
      expect(events.some((event) => event.event === "prompt-answer")).toBe(false);
    } finally {
      await interrupted.stop();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
