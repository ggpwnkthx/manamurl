import { assertNever, Bug } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";
import {
  type KnownValues,
  PROJECT_SETTINGS,
  type ProjectSettingKey,
} from "../../shared/project-settings";
import type { ProjectRecord } from "../../shared/records/projects";
import type { WorkspaceValues } from "./workspace-values";

export type SettingProblem = {
  key: ProjectSettingKey;
  label: string;
  option: string;
  value: string;
  cause: string;
};

const START_SETTING_KEYS: ReadonlySet<ProjectSettingKey> = new Set([
  "mainBranch",
  "host",
  "harness",
  "model",
  "nested",
  "networkMode",
  "allow",
  "memoryMb",
  "cpus",
  "pids",
  "image",
  "newerImages",
]);

function jsonText(value: unknown): string {
  const text = JSON.stringify(value);
  return text === undefined ? String(value) : text;
}

export function findSettingProblems(project: ProjectRecord, known: KnownValues): SettingProblem[] {
  const problems: SettingProblem[] = [];
  for (const setting of PROJECT_SETTINGS) {
    if (!Object.hasOwn(project.settings, setting.key)) {
      continue;
    }
    const value = project.settings[setting.key];
    if (value === undefined) {
      continue;
    }
    const result = setting.check(value, known);
    switch (result.kind) {
      case "success":
        break;
      case "failure":
        problems.push({
          key: setting.key,
          label: setting.label,
          option: setting.option,
          value: jsonText(value),
          cause: `Permitted: ${setting.permitted}.`,
        });
        break;
      case "unknown":
        throw new Bug(`check gave an unknown result: ${result.cause}`);
      default:
        return assertNever(result);
    }
  }
  return problems;
}

export function mayStartProject(
  project: ProjectRecord,
  request: Partial<WorkspaceValues>,
  known: KnownValues,
): Outcome<true, "setting_not_correct"> {
  const requested = request as Partial<Record<ProjectSettingKey, unknown>>;
  const problems = findSettingProblems(project, known).filter(
    (problem) => START_SETTING_KEYS.has(problem.key) && requested[problem.key] === undefined,
  );
  if (problems.length === 0) {
    return success(true);
  }
  const lines = problems.map(
    (problem) =>
      `${problem.label}: ${problem.value} is not correct. ${problem.cause} Run "manamurl project set ${project.name} ${problem.option} <value>".`,
  );
  return failure("setting_not_correct", lines.join("\n"));
}
