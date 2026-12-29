import {
  closeSync,
  existsSync,
  fchmodSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  watch,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import type { Clock } from "../../shared/clock";
import {
  DEFAULT_GLOBAL_SETTINGS,
  type GlobalSettings,
  parseGlobalSettings,
  type SettingError,
} from "../../shared/global-settings";
import { failure, type Outcome, success } from "../../shared/outcome";
import { type ActionCaller, onlyPerson } from "../caller";

export type SettingsState = {
  settings: GlobalSettings;
  errors: SettingError[];
  unknownNames: string[];
  mayMakeWorkspace: Outcome<true, "settings_not_correct">;
};

export interface SettingsFile {
  state(): SettingsState;
  set(
    caller: ActionCaller,
    setting: string,
    value: unknown,
  ): Promise<
    Outcome<true, "person_only" | "settings_not_correct" | "not_permitted" | "not_writable">
  >;
  close(): void;
}

const UNREADABLE_ERROR: SettingError = {
  setting: "file",
  cause: "The file is not readable.",
};

const NOT_OBJECT_ERROR: SettingError = {
  setting: "file",
  cause: "The file is not a JSON object.",
};

type ReadResult =
  | {
      kind: "success";
      settings: GlobalSettings;
      unknownNames: string[];
      object: Record<string, unknown>;
    }
  | { kind: "absent" }
  | { kind: "errors"; errors: SettingError[]; unknownNames: string[] };

function isAbsentError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rawObject(text: string): Record<string, unknown> | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    void error;
    return undefined;
  }
  return isObject(value) ? value : undefined;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function removeFile(path: string): void {
  try {
    unlinkSync(path);
  } catch (error) {
    void error;
  }
}

function setNestedValue(object: Record<string, unknown>, setting: string, value: unknown): void {
  const parts = setting.split(".");
  let parent = object;
  for (const part of parts.slice(0, -1)) {
    const next = parent[part];
    if (isObject(next)) {
      parent = next;
    } else {
      const created: Record<string, unknown> = {};
      parent[part] = created;
      parent = created;
    }
  }
  const leaf = parts.at(-1);
  if (leaf === undefined) {
    return;
  }
  if (value === null) {
    delete parent[leaf];
  } else {
    parent[leaf] = value;
  }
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
    const object = rawObject(text);
    if (object !== undefined) {
      return {
        kind: "success",
        settings: parsed.settings.item,
        unknownNames: parsed.unknownNames,
        object,
      };
    }
    return { kind: "errors", errors: [{ ...NOT_OBJECT_ERROR }], unknownNames: [] };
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
  let settingQueue: Promise<void> = Promise.resolve();
  let temporaryCount = 0;

  function writeText(path: string, text: string): Outcome<true, "not_writable"> {
    let temporaryPath: string | undefined;
    try {
      let target: string;
      try {
        target = realpathSync(path);
      } catch (error) {
        void error;
        target = join(realpathSync(dirname(path)), basename(path));
      }
      const mode = existsSync(target) ? statSync(target).mode & 0o777 : 0o600;
      temporaryCount += 1;
      temporaryPath = join(
        dirname(target),
        `.${basename(target)}.${process.pid}.${temporaryCount}.tmp`,
      );
      const descriptor = openSync(temporaryPath, "w", mode);
      try {
        writeFileSync(descriptor, text, "utf8");
        fchmodSync(descriptor, mode);
        fsyncSync(descriptor);
      } finally {
        closeSync(descriptor);
      }
      renameSync(temporaryPath, target);
      temporaryPath = undefined;
      return success(true);
    } catch (error) {
      if (temporaryPath !== undefined) {
        removeFile(temporaryPath);
      }
      return failure("not_writable", errorText(error));
    }
  }

  function changeSetting(
    caller: ActionCaller,
    setting: string,
    value: unknown,
  ): Outcome<true, "person_only" | "settings_not_correct" | "not_permitted" | "not_writable"> {
    const callerCheck = onlyPerson(caller, "change global settings");
    if (callerCheck.kind === "failure") {
      return callerCheck;
    }
    const read = readResult(deps.path);
    if (read.kind === "errors") {
      return failure("settings_not_correct", notCorrectMessage(deps.path, read.errors));
    }
    const object = read.kind === "absent" ? {} : read.object;
    const oldUnknownNames = read.kind === "absent" ? [] : read.unknownNames;
    setNestedValue(object, setting, value);
    const text = `${JSON.stringify(object, null, 2)}\n`;
    const parsed = parseGlobalSettings(text);
    const newUnknownNames = parsed.unknownNames.filter((name) => !oldUnknownNames.includes(name));
    const problems = [
      ...parsed.errors.map((error) => `${error.setting}: ${error.cause}`),
      ...newUnknownNames.map((name) => `${name}: unknown name`),
    ];
    if (problems.length > 0) {
      return failure("not_permitted", problems.join(" "));
    }
    const written = writeText(deps.path, text);
    if (written.kind === "failure") {
      return written;
    }
    const next = buildState(readResult(deps.path));
    current = next;
    serialized = JSON.stringify(next);
    deps.onChange(next);
    return success(true);
  }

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
    set(caller, setting, value) {
      const run = settingQueue.then(() => changeSetting(caller, setting, value));
      settingQueue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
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
