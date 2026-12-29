import { expect, test } from "bun:test";
import { ABSENT, found } from "../../shared/outcome";
import { exampleProject } from "../../testing/record-examples";
import { valuesForWorkspace, type WorkspaceValues } from "./workspace-values";

type FieldValue = WorkspaceValues[keyof WorkspaceValues];

type FieldCase = {
  field: keyof WorkspaceValues;
  request: Partial<WorkspaceValues>;
  requestValue: FieldValue;
  projectSettings: Record<string, unknown>;
  projectValue: FieldValue;
  defaultValue: FieldValue;
};

test("PRJ-13: the value of the workspace comes before that of the project", () => {
  const cases: FieldCase[] = [
    {
      field: "host",
      request: { host: "request-host" },
      requestValue: "request-host",
      projectSettings: { host: "project-host" },
      projectValue: "project-host",
      defaultValue: "local",
    },
    {
      field: "harness",
      request: { harness: "request-harness" },
      requestValue: "request-harness",
      projectSettings: { harness: "project-harness" },
      projectValue: "project-harness",
      defaultValue: "claude",
    },
    {
      field: "model",
      request: { model: "request-model" },
      requestValue: "request-model",
      projectSettings: { model: "project-model" },
      projectValue: "project-model",
      defaultValue: "default",
    },
    {
      field: "nested",
      request: { nested: true },
      requestValue: true,
      projectSettings: { nested: false },
      projectValue: false,
      defaultValue: false,
    },
    {
      field: "networkMode",
      request: { networkMode: "open" },
      requestValue: "open",
      projectSettings: { networkMode: "allowlist" },
      projectValue: "allowlist",
      defaultValue: "public",
    },
    {
      field: "allow",
      request: { allow: ["request.example"] },
      requestValue: ["request.example"],
      projectSettings: { allow: ["project.example"] },
      projectValue: ["project.example"],
      defaultValue: [],
    },
    {
      field: "memoryMb",
      request: { memoryMb: found(2048) },
      requestValue: found(2048),
      projectSettings: { memoryMb: 1024 },
      projectValue: found(1024),
      defaultValue: ABSENT,
    },
    {
      field: "cpus",
      request: { cpus: found(4) },
      requestValue: found(4),
      projectSettings: { cpus: 2 },
      projectValue: found(2),
      defaultValue: ABSENT,
    },
    {
      field: "pids",
      request: { pids: 512 },
      requestValue: 512,
      projectSettings: { pids: 1024 },
      projectValue: 1024,
      defaultValue: 4096,
    },
  ];

  for (const entry of cases) {
    const project = exampleProject({ settings: entry.projectSettings });
    const fromRequest = valuesForWorkspace(entry.request, project);
    expect(fromRequest[entry.field]).toEqual(entry.requestValue);

    const fromProject = valuesForWorkspace({}, project);
    expect(fromProject[entry.field]).toEqual(entry.projectValue);

    const fromDefault = valuesForWorkspace({}, exampleProject());
    expect(fromDefault[entry.field]).toEqual(entry.defaultValue);
  }
});

test("PRJ-14: a change of the project does not change stored values", () => {
  const allow = ["one.example"];
  const project = exampleProject({
    settings: {
      host: "host-one",
      networkMode: "allowlist",
      allow,
    },
  });
  const values = valuesForWorkspace({}, project);
  const before = JSON.stringify(values);

  project.settings.host = "host-two";
  project.settings.networkMode = "open";
  allow.push("two.example");

  expect(JSON.stringify(values)).toBe(before);
});

test("PRJ-52: the mode open needs a selection", () => {
  const modes = [undefined, "public", "allowlist", "open"] as const;
  for (const requestMode of modes) {
    for (const projectMode of modes) {
      const request: Partial<WorkspaceValues> =
        requestMode === undefined ? {} : { networkMode: requestMode };
      const settings: Record<string, unknown> =
        projectMode === undefined ? {} : { networkMode: projectMode };
      const result = valuesForWorkspace(request, exampleProject({ settings }));
      const expected =
        requestMode !== undefined
          ? requestMode
          : projectMode !== undefined
            ? projectMode
            : "public";

      expect(result.networkMode).toBe(expected);
      expect(result.networkMode === "open").toBe(
        requestMode === "open" || (requestMode === undefined && projectMode === "open"),
      );
    }
  }
});
