import { PROJECT_SETTINGS, type ProjectSettingKey } from "./project-settings";

export const PROJECT_FIELDS: Readonly<Record<ProjectSettingKey, string>> = {
  name: "name",
  mainBranch: "defaultBranch",
  host: "defaults.host",
  harness: "defaults.harness",
  model: "defaults.model",
  nested: "defaults.nested",
  networkMode: "defaults.egress.mode",
  allow: "defaults.egress.allow",
  memoryMb: "defaults.limits.memoryMb",
  cpus: "defaults.limits.cpus",
  pids: "defaults.limits.pids",
  image: "image",
  newerImages: "newerImages",
  setup: "setup",
  testCommand: "testCommand",
  testMinutes: "testMinutes",
  ports: "ports",
  publish: "publish",
  publicSkills: "publicSkills",
};

function setAtPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split(".");
  let current = target;
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    if (part === undefined) {
      continue;
    }
    if (index === parts.length - 1) {
      current[part] = value;
      return;
    }
    const existing = current[part];
    if (existing === undefined) {
      const next: Record<string, unknown> = {};
      current[part] = next;
      current = next;
    } else {
      current = existing as Record<string, unknown>;
    }
  }
}

export function projectFields(settings: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = { defaults: { egress: {}, limits: {} } };
  for (const setting of PROJECT_SETTINGS) {
    const stored = settings[setting.key];
    const value = stored === undefined ? setting.defaultValue : stored;
    if (value === undefined) {
      continue;
    }
    setAtPath(fields, PROJECT_FIELDS[setting.key], value);
  }
  return fields;
}
