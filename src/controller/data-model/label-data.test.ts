import { describe, expect, test } from "bun:test";
import type { ProjectRecord, WorkspaceRecord } from "../../shared/records/projects";
import { discoveryDataOf, type LabelFault, readLabelData } from "./label-data";
import { configLabel } from "./object-labels";

function makeWorkspace(): WorkspaceRecord {
  return {
    id: "wsabc123",
    name: "ws-one",
    projectId: "proj001",
    hostId: "local",
    state: "running",
    role: "independent",
    agentStartMark: "none",
    supervisorInstance: "instance-1",
    branch: "main",
    baseCommit: "a".repeat(40),
    startSettings: { harness: "claude" },
    archived: false,
    pinned: false,
  };
}

function makeProject(): ProjectRecord {
  return {
    id: "proj001",
    name: "Project One",
    source: "/srv/a",
    settings: {
      mainBranch: "main",
      harness: "claude",
      publish: "ask",
      networkMode: "public",
      allow: [],
      ports: [],
      pids: 4096,
      nested: false,
    },
    approvedAddresses: [],
  };
}

const harnesses = new Set(["claude"]);
const CONFIG_KEY = ["manamurl", "config"].join(".");

function labelsOf(workspace: WorkspaceRecord, project: ProjectRecord): Record<string, string> {
  const result = configLabel(discoveryDataOf({ id: workspace.id, record: workspace }, project));
  if (result.kind !== "success") {
    throw new Error(`configLabel failed: ${result.message}`);
  }
  return { ...result.value, "manamurl.workspace": workspace.id };
}

function withConfig(
  labels: Readonly<Record<string, string>>,
  change: (config: Record<string, unknown>) => void,
): Record<string, string> {
  const config = JSON.parse(labels[CONFIG_KEY] ?? "{}") as Record<string, unknown>;
  change(config);
  return { ...labels, [CONFIG_KEY]: JSON.stringify(config) };
}

describe("label data", () => {
  test("CMP-28: the label has the workspace and project data", () => {
    const workspace = makeWorkspace();
    const project = makeProject();
    const data = discoveryDataOf({ id: workspace.id, record: workspace }, project);
    const labels = configLabel(data);
    expect(labels.kind).toBe("success");
    if (labels.kind !== "success") {
      return;
    }
    const read = readLabelData({ ...labels.value, "manamurl.workspace": workspace.id }, harnesses);
    expect(read.kind).toBe("success");
    if (read.kind === "success") {
      expect(read.value).toEqual(data);
    }
  });

  test("CMP-29: the label has no task prompt", () => {
    const workspace: WorkspaceRecord = {
      ...makeWorkspace(),
      startSettings: {
        harness: "claude",
        prompt: "zq81-prompt",
        taskPrompt: "zq81-prompt",
      },
    };
    const project: ProjectRecord = {
      ...makeProject(),
      settings: { ...makeProject().settings, setup: "zq82-setup" },
    };
    const result = configLabel(discoveryDataOf({ id: workspace.id, record: workspace }, project));
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      return;
    }
    const text = result.value[CONFIG_KEY] ?? "";
    expect(text).not.toContain("zq81");
    expect(text).not.toContain("zq82");
  });

  test("CMP-32: each check that fails refuses the data", () => {
    const base = labelsOf(makeWorkspace(), makeProject());
    const invalid: { labels: Record<string, string>; fault: LabelFault }[] = [
      {
        labels: withConfig(base, (config) => {
          config.workspaceId = "abcde";
        }),
        fault: "workspace_id",
      },
      {
        labels: withConfig(base, (config) => {
          config.projectId = "abcde";
        }),
        fault: "project_id",
      },
      {
        labels: { ...base, "manamurl.workspace": "wsother123" },
        fault: "id_disagrees",
      },
      {
        labels: withConfig(base, (config) => {
          config.source = "/srv/a\nb";
        }),
        fault: "source",
      },
      {
        labels: withConfig(base, (config) => {
          config.source = "file:///x";
        }),
        fault: "source",
      },
      {
        labels: withConfig(base, (config) => {
          config.workspaceName = "a--b";
        }),
        fault: "workspace_name",
      },
      {
        labels: withConfig(base, (config) => {
          config.branch = "a..b";
        }),
        fault: "branch",
      },
      {
        labels: withConfig(base, (config) => {
          config.branch = "a.lock";
        }),
        fault: "branch",
      },
      {
        labels: withConfig(base, (config) => {
          config.baseCommit = "1".repeat(39);
        }),
        fault: "base",
      },
      {
        labels: withConfig(base, (config) => {
          config.harness = "x";
        }),
        fault: "harness",
      },
    ];
    for (const entry of invalid) {
      const result = readLabelData(entry.labels, harnesses);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe(entry.fault);
      }
    }
  });

  test("CMP-32: the three source forms are accepted", () => {
    const base = labelsOf(makeWorkspace(), makeProject());
    for (const source of ["/srv/a", "https://example.org/a.git", "git@example.org:a/b.git"]) {
      const labels = withConfig(base, (config) => {
        config.source = source;
      });
      const result = readLabelData(labels, harnesses);
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        expect(result.value.source).toBe(source);
      }
    }
  });
});
