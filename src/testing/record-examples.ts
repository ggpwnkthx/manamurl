import type { ProjectRecord, WorkspaceRecord } from "../shared/records/projects";

export function exampleProject(change?: Partial<ProjectRecord>): ProjectRecord {
  return {
    id: "project1",
    name: "project",
    source: "example",
    settings: {},
    approvedAddresses: [],
    ...change,
  };
}

export function exampleWorkspace(change?: Partial<WorkspaceRecord>): WorkspaceRecord {
  return {
    id: "workspace1",
    name: "workspace",
    projectId: "project1",
    hostId: "aaaaaaaaaa",
    state: "stopped",
    role: "independent",
    agentStartMark: "none",
    branch: "main",
    baseCommit: "0000000000000000000000000000000000000000",
    startSettings: {},
    archived: false,
    pinned: false,
    ...change,
  };
}
