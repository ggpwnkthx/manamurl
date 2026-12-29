import { expect, test } from "bun:test";
import { mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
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
