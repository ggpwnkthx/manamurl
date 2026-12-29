import { existsSync, mkdirSync, readFileSync, watch } from "node:fs";
import { basename, dirname } from "node:path";
import type { Clock } from "../../shared/clock";
import {
  DEFAULT_GLOBAL_SETTINGS,
  type GlobalSettings,
  parseGlobalSettings,
  type SettingError,
} from "../../shared/global-settings";
import { failure, type Outcome, success } from "../../shared/outcome";

export type SettingsState = {
  settings: GlobalSettings;
  errors: SettingError[];
  unknownNames: string[];
  mayMakeWorkspace: Outcome<true, "settings_not_correct">;
};

export interface SettingsFile {
  state(): SettingsState;
  close(): void;
}

const UNREADABLE_ERROR: SettingError = {
  setting: "file",
  cause: "The file is not readable.",
};

type ReadResult =
  | { kind: "success"; settings: GlobalSettings; unknownNames: string[] }
  | { kind: "absent" }
  | { kind: "errors"; errors: SettingError[]; unknownNames: string[] };

function isAbsentError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function readResult(path: string): ReadResult {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (isAbsentError(error)) {
      return { kind: "absent" };
    }
    return { kind: "errors", errors: [{ ...UNREADABLE_ERROR }], unknownNames: [] };
  }
  const parsed = parseGlobalSettings(text);
  if (parsed.settings.found) {
    return {
      kind: "success",
      settings: parsed.settings.item,
      unknownNames: parsed.unknownNames,
    };
  }
  return {
    kind: "errors",
    errors: parsed.errors,
    unknownNames: parsed.unknownNames,
  };
}

function notCorrectMessage(path: string, errors: SettingError[]): string {
  let message = `The global settings file ${path} is not correct.`;
  for (const error of errors) {
    message += ` ${error.setting}: ${error.cause}`;
  }
  return message;
}

export function openSettingsFile(deps: {
  path: string;
  clock: Clock;
  onChange(state: SettingsState): void;
}): SettingsFile {
  const directory = dirname(deps.path);
  if (!existsSync(directory)) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
  }

  let lastCorrect: GlobalSettings | undefined;

  function buildState(result: ReadResult): SettingsState {
    if (result.kind === "success") {
      lastCorrect = result.settings;
      return {
        settings: result.settings,
        errors: [],
        unknownNames: result.unknownNames,
        mayMakeWorkspace: success(true),
      };
    }
    if (result.kind === "absent") {
      lastCorrect = DEFAULT_GLOBAL_SETTINGS;
      return {
        settings: DEFAULT_GLOBAL_SETTINGS,
        errors: [],
        unknownNames: [],
        mayMakeWorkspace: success(true),
      };
    }
    if (lastCorrect !== undefined) {
      return {
        settings: lastCorrect,
        errors: result.errors,
        unknownNames: result.unknownNames,
        mayMakeWorkspace: success(true),
      };
    }
    return {
      settings: DEFAULT_GLOBAL_SETTINGS,
      errors: result.errors,
      unknownNames: result.unknownNames,
      mayMakeWorkspace: failure(
        "settings_not_correct",
        notCorrectMessage(deps.path, result.errors),
      ),
    };
  }

  let current = buildState(readResult(deps.path));
  let serialized = JSON.stringify(current);
  let closed = false;
  let cancelTimer: (() => void) | undefined;

  function refresh(): void {
    if (closed) {
      return;
    }
    const next = buildState(readResult(deps.path));
    const nextSerialized = JSON.stringify(next);
    if (nextSerialized === serialized) {
      return;
    }
    current = next;
    serialized = nextSerialized;
    deps.onChange(next);
  }

  const fileName = basename(deps.path);
  const watcher = watch(directory, (_event, name) => {
    if (closed) {
      return;
    }
    if (name === null || name.toString() !== fileName) {
      return;
    }
    if (cancelTimer !== undefined) {
      cancelTimer();
      cancelTimer = undefined;
    }
    cancelTimer = deps.clock.after(100, () => {
      cancelTimer = undefined;
      refresh();
    });
  });

  return {
    state(): SettingsState {
      return current;
    },
    close(): void {
      closed = true;
      if (cancelTimer !== undefined) {
        cancelTimer();
        cancelTimer = undefined;
      }
      watcher.close();
    },
  };
}
