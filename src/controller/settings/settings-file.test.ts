import { expect, test } from "bun:test";
import {
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { openSettingsFile, type SettingsState } from "./settings-file";

function openTestFile(path: string) {
  const queued: SettingsState[] = [];
  let waiter:
    | {
        resolve(state: SettingsState): void;
      }
    | undefined;

  const file = openSettingsFile({
    path,
    clock: systemClock,
    onChange(state) {
      if (waiter !== undefined) {
        const current = waiter;
        waiter = undefined;
        current.resolve(state);
      } else {
        queued.push(state);
      }
    },
  });

  function nextChange(): Promise<SettingsState> {
    const next = queued.shift();
    if (next !== undefined) {
      return Promise.resolve(next);
    }
    return new Promise<SettingsState>((resolve, reject) => {
      const cancel = systemClock.after(5000, () => {
        waiter = undefined;
        reject(new Error("No change of the settings file within 5000 ms."));
      });
      waiter = {
        resolve(state) {
          cancel();
          resolve(state);
        },
      };
    });
  }

  return { file, nextChange };
}

test("PRJ-24: a bad file during operation keeps the last values", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-settings-"));
  const path = join(directory, "settings.json");
  try {
    writeFileSync(path, '{"keptTextDays": 5}');
    const { file, nextChange } = openTestFile(path);
    try {
      expect(file.state().settings.keptTextDays).toBe(5);
      expect(file.state().mayMakeWorkspace.kind).toBe("success");
      writeFileSync(path, '{"keptT');
      const state = await nextChange();
      expect(state.errors).toHaveLength(1);
      expect(state.errors[0]?.setting).toBe("file");
      expect(state.settings.keptTextDays).toBe(5);
      expect(state.mayMakeWorkspace.kind).toBe("success");
    } finally {
      file.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("PRJ-25: a bad file at the start refuses new workspaces", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-settings-"));
  const path = join(directory, "settings.json");
  try {
    writeFileSync(path, '{"allow": 443}');
    const { file, nextChange } = openTestFile(path);
    try {
      const initial = file.state();
      expect(initial.mayMakeWorkspace.kind).toBe("failure");
      if (initial.mayMakeWorkspace.kind === "failure") {
        expect(initial.mayMakeWorkspace.message).toContain(path);
        expect(initial.mayMakeWorkspace.message).toContain(
          "allow: The value must be a list of names.",
        );
      }
      writeFileSync(path, "{}");
      const state = await nextChange();
      expect(state.mayMakeWorkspace.kind).toBe("success");
    } finally {
      file.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("PRJ-22: a change of the file is read without a restart", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-settings-"));
  const path = join(directory, "settings.json");
  const temporaryPath = join(directory, "settings.tmp");
  try {
    writeFileSync(path, '{"keptTextDays": 5}');
    const { file, nextChange } = openTestFile(path);
    try {
      writeFileSync(temporaryPath, '{"keptTextDays": 6}');
      renameSync(temporaryPath, path);
      const first = await nextChange();
      expect(first.settings.keptTextDays).toBe(6);

      writeFileSync(temporaryPath, '{"keptTextDays": 7}');
      renameSync(temporaryPath, path);
      const second = await nextChange();
      expect(second.settings.keptTextDays).toBe(7);
    } finally {
      file.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

async function readFirstLine(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (!text.includes("\n")) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text.split("\n")[0] ?? "";
}

async function waitForReady(child: Bun.Subprocess<"pipe", "pipe", "pipe">): Promise<string> {
  let cancel = () => {};
  const timeout = new Promise<never>((_, reject) => {
    cancel = systemClock.after(10_000, () => {
      reject(new Error("The write-setting script did not print READY."));
    });
  });
  try {
    return await Promise.race([readFirstLine(child.stdout), timeout]);
  } finally {
    cancel();
  }
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCompleteSettingsFile(text: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    void error;
    return false;
  }
  return (
    isJsonObject(parsed) &&
    parsed.alow === 1 &&
    typeof parsed.keptTextDays === "number" &&
    Number.isInteger(parsed.keptTextDays)
  );
}

test("PRJ-27: a write keeps all other contents", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-settings-"));
  const path = join(directory, "settings.json");
  try {
    writeFileSync(path, '{"alow": [1], "keptTextDays": 5, "build": {"network": "host"}}');
    const changes: SettingsState[] = [];
    const file = openSettingsFile({
      path,
      clock: systemClock,
      onChange(state) {
        changes.push(state);
      },
    });
    try {
      const result = await file.set({ kind: "person" }, "keptTextDays", 9);
      expect(result.kind).toBe("success");
      expect(changes.length).toBeGreaterThan(0);
      expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
        alow: [1],
        keptTextDays: 9,
        build: { network: "host" },
      });
      expect(readdirSync(directory)).toEqual(["settings.json"]);
    } finally {
      file.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("PRJ-19: an agent and a bad file change nothing", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-settings-"));
  const path = join(directory, "settings.json");
  try {
    writeFileSync(path, '{"keptTextDays": 5}');
    const file = openSettingsFile({
      path,
      clock: systemClock,
      onChange() {},
    });
    try {
      const beforeAgent = readFileSync(path);
      const byAgent = await file.set(
        { kind: "agent", workspaceId: "workspace-1" },
        "keptTextDays",
        9,
      );
      expect(byAgent.kind).toBe("failure");
      if (byAgent.kind === "failure") {
        expect(byAgent.reason).toBe("person_only");
      }
      expect(readFileSync(path).equals(beforeAgent)).toBe(true);

      writeFileSync(path, '{"keptT');
      const beforeBad = readFileSync(path);
      const bad = await file.set({ kind: "person" }, "keptTextDays", 9);
      expect(bad.kind).toBe("failure");
      if (bad.kind === "failure") {
        expect(bad.reason).toBe("settings_not_correct");
      }
      expect(readFileSync(path).equals(beforeBad)).toBe(true);
    } finally {
      file.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("PRJ-28: the file is complete after each stop", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-settings-"));
  const script = join(import.meta.dir, "../../../scripts/dev/write-setting.ts");
  const started = systemClock.now();
  try {
    const rounds = 30;
    const complete = await Promise.all(
      Array.from({ length: rounds }, async (_, index) => {
        const path = join(directory, `settings-${index}.json`);
        writeFileSync(path, '{"alow": 1, "keptTextDays": 0}');
        const waitMs = 20 + ((index * 37) % 81);
        const child = Bun.spawn(["bun", script, path], {
          env: { ...process.env },
          stdin: "pipe",
          stdout: "pipe",
          stderr: "pipe",
        });
        let ended = false;
        try {
          const ready = await waitForReady(child);
          if (ready !== "READY") {
            throw new Error(`The write-setting script printed ${ready}.`);
          }
          // This test measures the real time of a child process: the clock of a child cannot be
          // set (conventions section 6.2), so it waits with systemClock.
          await new Promise<void>((resolve) => {
            systemClock.after(waitMs, resolve);
          });
          child.kill("SIGKILL");
          await child.exited;
          ended = true;
          const text = readFileSync(path, "utf8");
          const isComplete = isCompleteSettingsFile(text);
          if (!isComplete) {
            process.stdout.write(
              `PRJ-28 round ${index + 1}: waiting time ${waitMs} ms left ${text}\n`,
            );
          }
          return isComplete;
        } finally {
          if (!ended) {
            child.kill("SIGKILL");
            await child.exited;
          }
        }
      }),
    );
    for (const isComplete of complete) {
      expect(isComplete).toBe(true);
    }
    expect(systemClock.now() - started).toBeLessThan(20_000);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("PRJ-28: a link stays a link", async () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-settings-"));
  const target = join(directory, "settings.json");
  const link = join(directory, "link.json");
  try {
    writeFileSync(target, '{"keptTextDays": 5}');
    symlinkSync(target, link);
    const file = openSettingsFile({
      path: link,
      clock: systemClock,
      onChange() {},
    });
    try {
      const result = await file.set({ kind: "person" }, "keptTextDays", 8);
      expect(result.kind).toBe("success");
      expect(lstatSync(link).isSymbolicLink()).toBe(true);
      expect(JSON.parse(readFileSync(target, "utf8")).keptTextDays).toBe(8);
    } finally {
      file.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
