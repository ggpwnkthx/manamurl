import { Bug } from "../../shared/bug";
import { ABSENT, type Found, found } from "../../shared/outcome";
import { PROJECT_SETTINGS, type ProjectSettingKey } from "../../shared/project-settings";
import type { ProjectRecord } from "../../shared/records/projects";

export type WorkspaceValues = {
  host: string;
  harness: string;
  model: string;
  nested: boolean;
  networkMode: "open" | "public" | "allowlist";
  allow: string[];
  memoryMb: Found<number>;
  cpus: Found<number>;
  pids: number;
};

function defaultFor(key: ProjectSettingKey): unknown {
  const setting = PROJECT_SETTINGS.find((entry) => entry.key === key);
  if (setting === undefined) {
    throw new Bug(`there is no project setting ${key}`);
  }
  return setting.defaultValue;
}

function selected(requestValue: unknown, project: ProjectRecord, key: ProjectSettingKey): unknown {
  if (requestValue !== undefined) {
    return requestValue;
  }
  const stored = project.settings[key];
  if (stored !== undefined) {
    return stored;
  }
  return defaultFor(key);
}

function limit(
  requestValue: Found<number> | undefined,
  project: ProjectRecord,
  key: "memoryMb" | "cpus",
): Found<number> {
  if (requestValue !== undefined) {
    return requestValue.found ? found(requestValue.item) : ABSENT;
  }
  const stored = project.settings[key];
  if (stored !== undefined) {
    return found(stored as number);
  }
  const fallback = defaultFor(key);
  return fallback === undefined ? ABSENT : found(fallback as number);
}

function networkModeOf(value: unknown): WorkspaceValues["networkMode"] {
  switch (value) {
    case "open":
    case "public":
    case "allowlist":
      return value;
    default:
      throw new Bug(`the network mode ${JSON.stringify(value)} is not valid`);
  }
}

export function valuesForWorkspace(
  request: Partial<WorkspaceValues>,
  project: ProjectRecord,
): WorkspaceValues {
  const storedHarness = project.settings.harness;
  const projectHarness =
    typeof storedHarness === "string" ? storedHarness : (defaultFor("harness") as string);
  const harness = request.harness !== undefined ? request.harness : projectHarness;
  const model =
    request.harness !== undefined &&
    request.harness !== projectHarness &&
    request.model === undefined
      ? (defaultFor("model") as string)
      : (selected(request.model, project, "model") as string);

  return {
    host: selected(request.host, project, "host") as string,
    harness,
    model,
    nested: selected(request.nested, project, "nested") as boolean,
    networkMode: networkModeOf(selected(request.networkMode, project, "networkMode")),
    allow: [...(selected(request.allow, project, "allow") as string[])],
    memoryMb: limit(request.memoryMb, project, "memoryMb"),
    cpus: limit(request.cpus, project, "cpus"),
    pids: selected(request.pids, project, "pids") as number,
  };
}
