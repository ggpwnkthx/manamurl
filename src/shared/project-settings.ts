import { assertNever, Bug } from "./bug";
import { failure, type Outcome, success } from "./outcome";

export type KnownValues = {
  harness: string;
  hosts: ReadonlySet<string>;
  branches: ReadonlySet<string>;
  harnesses: ReadonlySet<string>;
  modelPermitted(harness: string, model: string): boolean;
};

export type ProjectSettingKey =
  | "name"
  | "mainBranch"
  | "host"
  | "harness"
  | "model"
  | "nested"
  | "networkMode"
  | "allow"
  | "memoryMb"
  | "cpus"
  | "pids"
  | "image"
  | "newerImages"
  | "setup"
  | "testCommand"
  | "testMinutes"
  | "ports"
  | "publish"
  | "publicSkills";

export type ProjectSetting = {
  key: ProjectSettingKey;
  option: string;
  label: string;
  permitted: string;
  defaultValue: unknown;
  check(value: unknown, known: KnownValues): Outcome<unknown, "not_permitted">;
};

export type CheckedSettings = {
  set: Partial<Record<ProjectSettingKey, unknown>>;
  useDefault: ProjectSettingKey[];
};

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function jsonText(value: unknown): string {
  const text = JSON.stringify(value);
  if (text === undefined) {
    return String(value);
  }
  return text.length > 100 ? text.slice(0, 100) : text;
}

function refusalMessage(setting: ProjectSetting, value: unknown): string {
  return `${setting.label} (${setting.option}): ${jsonText(value)} is not permitted. Permitted: ${setting.permitted}.`;
}

function makeSetting(
  base: Omit<ProjectSetting, "check">,
  isPermitted: (value: unknown, known: KnownValues) => boolean,
): ProjectSetting {
  const setting: ProjectSetting = {
    ...base,
    check(value, known) {
      if (isPermitted(value, known)) {
        return success(value);
      }
      return failure("not_permitted", refusalMessage(setting, value));
    },
  };
  return setting;
}

export function isAllowlistName(text: string): boolean {
  const match = /^(?:\*\.)?([A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?)(?::(\d+))?$/.exec(text);
  if (match === null) {
    return false;
  }
  const portText = match[2];
  if (portText === undefined) {
    return true;
  }
  const port = Number(portText);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export const PROJECT_SETTINGS: readonly ProjectSetting[] = [
  makeSetting(
    {
      key: "name",
      option: "--name",
      label: "Name",
      permitted: "1 to 100 characters without control characters",
      defaultValue: undefined,
    },
    (value) =>
      typeof value === "string" &&
      value.length >= 1 &&
      value.length <= 100 &&
      [...value].every((character) => {
        const code = character.codePointAt(0) ?? 0;
        return code >= 0x20 && !(code >= 0x7f && code <= 0x9f);
      }),
  ),
  makeSetting(
    {
      key: "mainBranch",
      option: "--main-branch",
      label: "Main branch",
      permitted: "A branch of the origin",
      defaultValue: undefined,
    },
    (value, known) => typeof value === "string" && known.branches.has(value),
  ),
  makeSetting(
    {
      key: "host",
      option: "--host",
      label: "Default host",
      permitted: "A host in the store",
      defaultValue: "local",
    },
    (value, known) => typeof value === "string" && known.hosts.has(value),
  ),
  makeSetting(
    {
      key: "harness",
      option: "--harness",
      label: "Harness",
      permitted: "A harness that the controller knows",
      defaultValue: "claude",
    },
    (value, known) => typeof value === "string" && known.harnesses.has(value),
  ),
  makeSetting(
    {
      key: "model",
      option: "--model",
      label: "Model",
      permitted: "A model that the harness and the logins permit, or default",
      defaultValue: "default",
    },
    (value, known) =>
      value === "default" ||
      (typeof value === "string" &&
        value.length >= 1 &&
        value.length <= 200 &&
        known.modelPermitted(known.harness, value)),
  ),
  makeSetting(
    {
      key: "nested",
      option: "--containers",
      label: "Nested engine",
      permitted: "on or off",
      defaultValue: false,
    },
    (value) => typeof value === "boolean",
  ),
  makeSetting(
    {
      key: "networkMode",
      option: "--network",
      label: "Network mode",
      permitted: "open, public or allowlist",
      defaultValue: "public",
    },
    (value) => value === "open" || value === "public" || value === "allowlist",
  ),
  makeSetting(
    {
      key: "allow",
      option: "--allow",
      label: "Allowlist",
      permitted: "A list of names. A name can start with *. and can end with : and a port",
      defaultValue: [],
    },
    (value) =>
      isUnknownArray(value) &&
      value.every((entry) => typeof entry === "string" && isAllowlistName(entry)) &&
      new Set(value).size === value.length,
  ),
  makeSetting(
    {
      key: "memoryMb",
      option: "--memory",
      label: "Memory limit",
      permitted: "An integer of 1024 or more, in MiB",
      defaultValue: undefined,
    },
    (value) => typeof value === "number" && Number.isInteger(value) && value >= 1024,
  ),
  makeSetting(
    {
      key: "cpus",
      option: "--cpus",
      label: "Processor limit",
      permitted: "A positive number of processor units",
      defaultValue: undefined,
    },
    (value) => typeof value === "number" && Number.isFinite(value) && value > 0,
  ),
  makeSetting(
    {
      key: "pids",
      option: "--pids",
      label: "Process limit",
      permitted: "An integer of 256 or more",
      defaultValue: 4096,
    },
    (value) => typeof value === "number" && Number.isInteger(value) && value >= 256,
  ),
  makeSetting(
    {
      key: "image",
      option: "--image",
      label: "Custom image",
      permitted: "An image name of a maximum of 251 characters",
      defaultValue: undefined,
    },
    (value) => typeof value === "string" && /^[a-z0-9][A-Za-z0-9._:/@-]{0,250}$/.test(value),
  ),
  makeSetting(
    {
      key: "newerImages",
      option: "--newer-images",
      label: "Newer images at a start",
      permitted: "on or off",
      defaultValue: true,
    },
    (value) => typeof value === "boolean",
  ),
  makeSetting(
    {
      key: "setup",
      option: "--setup",
      label: "Setup command",
      permitted: "Text of a maximum of 4096 characters",
      defaultValue: undefined,
    },
    (value) => typeof value === "string" && value.length <= 4096,
  ),
  makeSetting(
    {
      key: "testCommand",
      option: "--test-command",
      label: "Test command",
      permitted: "Text of a maximum of 4096 characters",
      defaultValue: undefined,
    },
    (value) => typeof value === "string" && value.length <= 4096,
  ),
  makeSetting(
    {
      key: "testMinutes",
      option: "--test-limit",
      label: "Test time limit",
      permitted: "An integer from 1 to 60, in minutes",
      defaultValue: 10,
    },
    (value) => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 60,
  ),
  makeSetting(
    {
      key: "ports",
      option: "--ports",
      label: "Project port list",
      permitted: "Integers from 1 to 65535",
      defaultValue: [],
    },
    (value) =>
      isUnknownArray(value) &&
      value.every(
        (entry) =>
          typeof entry === "number" && Number.isInteger(entry) && entry >= 1 && entry <= 65535,
      ) &&
      new Set(value).size === value.length,
  ),
  makeSetting(
    {
      key: "publish",
      option: "--publish",
      label: "Publication setting",
      permitted: "ask, allow or deny",
      defaultValue: "ask",
    },
    (value) => value === "ask" || value === "allow" || value === "deny",
  ),
  makeSetting(
    {
      key: "publicSkills",
      option: "--public-skills",
      label: "Public-skill setting",
      permitted: "off or ask",
      defaultValue: "ask",
    },
    (value) => value === "off" || value === "ask",
  ),
];

export function checkSettings(
  values: Record<string, unknown>,
  known: KnownValues,
): Outcome<CheckedSettings, "not_permitted"> {
  const set: Partial<Record<ProjectSettingKey, unknown>> = {};
  const useDefault: ProjectSettingKey[] = [];
  const lines: string[] = [];

  const effectiveKnown: KnownValues =
    typeof values.harness === "string" && values.harness !== ""
      ? { ...known, harness: values.harness }
      : known;

  for (const [key, value] of Object.entries(values)) {
    const setting = PROJECT_SETTINGS.find((entry) => entry.key === key);
    if (setting === undefined) {
      lines.push(`${key}: there is no such setting.`);
      continue;
    }
    const isDefaultValue =
      value === "" || value === null || (isUnknownArray(value) && value.length === 0);
    if (isDefaultValue && setting.key !== "name") {
      useDefault.push(setting.key);
      continue;
    }
    const result = setting.check(value, effectiveKnown);
    switch (result.kind) {
      case "success":
        set[setting.key] = result.value;
        break;
      case "failure":
        lines.push(result.message);
        break;
      case "unknown":
        throw new Bug(`check gave an unknown result: ${result.cause}`);
      default:
        return assertNever(result);
    }
  }

  if (lines.length > 0) {
    return failure("not_permitted", lines.join("\n"));
  }
  return success({ set, useDefault });
}
