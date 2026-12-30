import { z } from "zod";
import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";
import { PROJECT_SETTINGS, type ProjectSettingKey } from "../../shared/project-settings";
import type { ProjectRecord, WorkspaceRecord } from "../../shared/records/projects";
import type { DiscoveryData, ProjectLabelValues } from "./object-labels";

export type LabelFault =
  | "not_readable"
  | "workspace_id"
  | "project_id"
  | "id_disagrees"
  | "source"
  | "workspace_name"
  | "branch"
  | "base"
  | "harness";

const SETTING_DEFAULTS = new Map<string, unknown>(
  PROJECT_SETTINGS.map((setting) => [setting.key, setting.defaultValue]),
);

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isPublication(value: unknown): value is ProjectLabelValues["publication"] {
  return value === "ask" || value === "allow" || value === "deny";
}

function isNetworkMode(value: unknown): value is ProjectLabelValues["networkMode"] {
  return value === "open" || value === "public" || value === "allowlist";
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "string");
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === "number");
}

function isNumber(value: unknown): value is number {
  return typeof value === "number";
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function settingValue<T>(
  stored: unknown,
  key: ProjectSettingKey,
  accepts: (value: unknown) => value is T,
  fallback: T,
): T {
  if (accepts(stored)) {
    return stored;
  }
  const defaultValue = SETTING_DEFAULTS.get(key);
  return accepts(defaultValue) ? defaultValue : fallback;
}

export function discoveryDataOf(
  workspace: { id: string; record: WorkspaceRecord },
  project: ProjectRecord,
): DiscoveryData {
  const record = workspace.record;
  const harness = settingValue(record.startSettings.harness, "harness", isString, "claude");
  const mainBranch = settingValue(project.settings.mainBranch, "mainBranch", isString, "");
  const publication = settingValue(project.settings.publish, "publish", isPublication, "ask");
  const networkMode = settingValue(
    project.settings.networkMode,
    "networkMode",
    isNetworkMode,
    "public",
  );
  const allow = settingValue(project.settings.allow, "allow", isStringArray, []);
  const ports = settingValue(project.settings.ports, "ports", isNumberArray, []);
  const pids = settingValue(project.settings.pids, "pids", isNumber, 4096);
  const nested = settingValue(project.settings.nested, "nested", isBoolean, false);
  return {
    workspaceId: workspace.id,
    workspaceName: record.name,
    branch: record.branch,
    baseCommit: record.baseCommit,
    harness,
    projectId: record.projectId,
    projectName: project.name,
    source: project.source,
    role: record.role,
    ...(record.supervisorInstance === undefined
      ? {}
      : { supervisorInstance: record.supervisorInstance }),
    values: {
      mainBranch,
      publication,
      networkMode,
      allow,
      ports,
      pids,
      nested,
    },
  };
}

const REQUIRED_FIELDS = [
  "workspaceId",
  "workspaceName",
  "branch",
  "baseCommit",
  "harness",
  "projectId",
  "projectName",
  "source",
] as const;

const ROLE_SCHEMA = z.enum(["independent", "orchestrator", "task"]);
const SUPERVISOR_INSTANCE_SCHEMA = z.string().refine((value) => {
  const length = [...value].length;
  return length >= 1 && length <= 128;
});
const VALUES_SCHEMA = z.object({
  mainBranch: z.string(),
  publication: z.enum(["ask", "allow", "deny"]),
  networkMode: z.enum(["open", "public", "allowlist"]),
  allow: z.array(z.string()),
  ports: z.array(z.number()),
  pids: z.number(),
  nested: z.boolean(),
});

const DISCOVERY_ID = /^[a-z0-9]{6,32}$/;
const BASE_COMMIT = /^[0-9a-f]{40,64}$/;
const WORKSPACE_NAME = /^(?!.*--)(?:[a-z0-9]|[a-z0-9][a-z0-9-]{0,38}[a-z0-9])$/;
const BRANCH_NAME = /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/;
const SOURCE_URL = /^(?:https?|ssh|git):\/\/\S+$/;
const SOURCE_SSH = /^[^\s@]+@[^\s:]+:\S+$/;

const MESSAGE_VALUE_LENGTH = 80;

function cleanValue(value: string): string {
  let cleaned = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      continue;
    }
    cleaned += character;
  }
  return [...cleaned].slice(0, MESSAGE_VALUE_LENGTH).join("");
}

function faultFailure(fault: LabelFault, value: string): Outcome<never, LabelFault> {
  return failure(fault, `${fault}: ${cleanValue(value)}`);
}

export function isWorkspaceName(name: string): boolean {
  return WORKSPACE_NAME.test(name);
}

function checkWorkspaceId(data: DiscoveryData): Outcome<true, LabelFault> {
  if (!DISCOVERY_ID.test(data.workspaceId)) {
    return faultFailure("workspace_id", data.workspaceId);
  }
  return success(true);
}

function checkProjectId(data: DiscoveryData): Outcome<true, LabelFault> {
  if (!DISCOVERY_ID.test(data.projectId)) {
    return faultFailure("project_id", data.projectId);
  }
  return success(true);
}

function checkIdAgrees(
  data: DiscoveryData,
  labels: Readonly<Record<string, string>>,
): Outcome<true, LabelFault> {
  if (labels["manamurl.workspace"] !== data.workspaceId) {
    return faultFailure("id_disagrees", data.workspaceId);
  }
  return success(true);
}

function isAllowedSource(source: string): boolean {
  if (source.startsWith("/")) {
    return !source.includes("\0") && !source.includes("\n");
  }
  if (SOURCE_URL.test(source)) {
    let url: URL;
    try {
      url = new URL(source);
    } catch {
      return false;
    }
    return url.username === "" && url.password === "";
  }
  return SOURCE_SSH.test(source);
}

function checkSource(data: DiscoveryData): Outcome<true, LabelFault> {
  if (!isAllowedSource(data.source)) {
    return faultFailure("source", data.source);
  }
  return success(true);
}

function checkWorkspaceName(data: DiscoveryData): Outcome<true, LabelFault> {
  if (!isWorkspaceName(data.workspaceName)) {
    return faultFailure("workspace_name", data.workspaceName);
  }
  return success(true);
}

function isBranchName(branch: string): boolean {
  const length = [...branch].length;
  if (length < 1 || length > 201) {
    return false;
  }
  if (!BRANCH_NAME.test(branch)) {
    return false;
  }
  if (
    branch.includes("..") ||
    branch.includes("//") ||
    branch.includes("/.") ||
    branch.endsWith("/") ||
    branch.endsWith(".")
  ) {
    return false;
  }
  return !branch.split("/").some((part) => part.endsWith(".lock"));
}

function checkBranch(data: DiscoveryData): Outcome<true, LabelFault> {
  if (!isBranchName(data.branch)) {
    return faultFailure("branch", data.branch);
  }
  return success(true);
}

function checkBaseCommit(data: DiscoveryData): Outcome<true, LabelFault> {
  if (!BASE_COMMIT.test(data.baseCommit)) {
    return faultFailure("base", data.baseCommit);
  }
  return success(true);
}

function checkHarness(
  data: DiscoveryData,
  harnesses: ReadonlySet<string>,
): Outcome<true, LabelFault> {
  if (!harnesses.has(data.harness)) {
    return faultFailure("harness", data.harness);
  }
  return success(true);
}

function runChecks(
  data: DiscoveryData,
  labels: Readonly<Record<string, string>>,
  harnesses: ReadonlySet<string>,
): Outcome<DiscoveryData, LabelFault> {
  const checks: Outcome<true, LabelFault>[] = [
    checkWorkspaceId(data),
    checkProjectId(data),
    checkIdAgrees(data, labels),
    checkSource(data),
    checkWorkspaceName(data),
    checkBranch(data),
    checkBaseCommit(data),
    checkHarness(data, harnesses),
  ];
  for (const check of checks) {
    switch (check.kind) {
      case "success":
        break;
      case "failure":
        return check;
      case "unknown":
        return check;
      default:
        return assertNever(check);
    }
  }
  return success(data);
}

export function readLabelData(
  labels: Readonly<Record<string, string>>,
  harnesses: ReadonlySet<string>,
): Outcome<DiscoveryData, LabelFault> {
  const raw = labels["manamurl.config"];
  if (raw === undefined) {
    return failure("not_readable", "The label manamurl.config is absent.");
  }
  if ([...raw].length > 65536) {
    return failure("not_readable", "The label manamurl.config is longer than 65536 characters.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return failure("not_readable", "The label manamurl.config is not valid JSON.");
  }
  const record: Record<string, unknown> =
    typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};

  const missing = (field: (typeof REQUIRED_FIELDS)[number]): Outcome<never, LabelFault> =>
    failure("not_readable", `The label manamurl.config has no ${field}.`);

  const workspaceId = record.workspaceId;
  if (typeof workspaceId !== "string") {
    return missing("workspaceId");
  }
  const workspaceName = record.workspaceName;
  if (typeof workspaceName !== "string") {
    return missing("workspaceName");
  }
  const branch = record.branch;
  if (typeof branch !== "string") {
    return missing("branch");
  }
  const baseCommit = record.baseCommit;
  if (typeof baseCommit !== "string") {
    return missing("baseCommit");
  }
  const harness = record.harness;
  if (typeof harness !== "string") {
    return missing("harness");
  }
  const projectId = record.projectId;
  if (typeof projectId !== "string") {
    return missing("projectId");
  }
  const projectName = record.projectName;
  if (typeof projectName !== "string") {
    return missing("projectName");
  }
  const source = record.source;
  if (typeof source !== "string") {
    return missing("source");
  }

  const role = ROLE_SCHEMA.safeParse(record.role);
  const supervisorInstance = SUPERVISOR_INSTANCE_SCHEMA.safeParse(record.supervisorInstance);
  const values = VALUES_SCHEMA.safeParse(record.values);
  const data: DiscoveryData = {
    workspaceId,
    workspaceName,
    branch,
    baseCommit,
    harness,
    projectId,
    projectName,
    source,
    ...(role.success ? { role: role.data } : {}),
    ...(supervisorInstance.success ? { supervisorInstance: supervisorInstance.data } : {}),
    ...(values.success ? { values: values.data } : {}),
  };
  return runChecks(data, labels, harnesses);
}
