import { expect, test } from "bun:test";
import type { KnownValues } from "../../shared/project-settings";
import { exampleProject } from "../../testing/record-examples";
import { findSettingProblems, mayStartProject } from "./setting-problems";

function knownValues(): KnownValues {
  return {
    harness: "claude",
    hosts: new Set(["local"]),
    branches: new Set(["main"]),
    harnesses: new Set(["claude"]),
    modelPermitted: () => true,
  };
}

test("PRJ-17: a value that is no longer correct stays and is shown", () => {
  const project = exampleProject({
    settings: { harness: "gone", host: "aaaaaaaaaa", mainBranch: "old" },
  });
  const before = structuredClone(project);
  const problems = findSettingProblems(project, knownValues());

  expect(problems).toHaveLength(3);
  const byKey = new Map(problems.map((problem) => [problem.key, problem]));
  expect(byKey.get("harness")).toEqual({
    key: "harness",
    label: "Harness",
    option: "--harness",
    value: '"gone"',
    cause: "Permitted: A harness that the controller knows.",
  });
  expect(byKey.get("host")).toEqual({
    key: "host",
    label: "Default host",
    option: "--host",
    value: '"aaaaaaaaaa"',
    cause: "Permitted: A host in the store.",
  });
  expect(byKey.get("mainBranch")).toEqual({
    key: "mainBranch",
    label: "Main branch",
    option: "--main-branch",
    value: '"old"',
    cause: "Permitted: A branch of the origin.",
  });
  expect(project).toEqual(before);
});

test("PRJ-18: a start with a bad setting is refused", () => {
  const project = exampleProject({ settings: { harness: "gone" } });
  const known = knownValues();

  const refused = mayStartProject(project, {}, known);
  expect(refused.kind).toBe("failure");
  if (refused.kind === "failure") {
    expect(refused.reason).toBe("setting_not_correct");
    expect(refused.message).toContain('Harness: "gone" is not correct.');
  }

  const overridden = mayStartProject(project, { harness: "claude" }, known);
  expect(overridden.kind).toBe("success");
  if (overridden.kind === "success") {
    expect(overridden.value).toBe(true);
  }

  const notNeeded = exampleProject({ settings: { testMinutes: 99 } });
  const ignored = mayStartProject(notNeeded, {}, known);
  expect(ignored.kind).toBe("success");
  if (ignored.kind === "success") {
    expect(ignored.value).toBe(true);
  }
});
