import { failure, type Outcome, success } from "../../shared/outcome";
import { projectKind, workspaceKind } from "../../shared/records/projects";
import type { Store } from "../store/store";
import { LOCAL_HOST_ID } from "./host-records";

export type HostUse = {
  workspaces: { name: string; archived: boolean }[];
  projects: { name: string }[];
  badRecords: { kind: "workspace" | "project"; key: string }[];
};

export type RemovalRefusal = "local_host" | "has_workspaces" | "used_by_projects";

export function readHostUse(store: Store, hostId: string): HostUse {
  const workspaces = store
    .list(workspaceKind)
    .filter((stored) => stored.value.hostId === hostId)
    .map((stored) => ({ name: stored.value.name, archived: stored.value.archived }));
  const projects = store
    .list(projectKind)
    .filter((stored) => stored.value.settings.host === hostId)
    .map((stored) => ({ name: stored.value.name }));
  const badRecords: HostUse["badRecords"] = [];
  for (const record of store.badRecords()) {
    if (record.kind === "workspace" || record.kind === "project") {
      badRecords.push({ kind: record.kind, key: record.key });
    }
  }
  return { workspaces, projects, badRecords };
}

export function mayRemoveHost(hostId: string, use: HostUse): Outcome<true, RemovalRefusal> {
  if (hostId === LOCAL_HOST_ID) {
    return failure("local_host", "The local host always stays.");
  }
  const workspaceNames = [
    ...use.workspaces.map((workspace) =>
      workspace.archived ? `${workspace.name} (archived)` : workspace.name,
    ),
    ...use.badRecords
      .filter((record) => record.kind === "workspace")
      .map((record) => `${record.key} (record not readable)`),
  ];
  if (workspaceNames.length > 0) {
    return failure(
      "has_workspaces",
      `The host has these workspaces: ${workspaceNames.join(", ")}.`,
    );
  }
  const projectNames = [
    ...use.projects.map((project) => project.name),
    ...use.badRecords
      .filter((record) => record.kind === "project")
      .map((record) => `${record.key} (record not readable)`),
  ];
  if (projectNames.length > 0) {
    return failure(
      "used_by_projects",
      `These projects use the host: ${projectNames.join(", ")}. Run "manamurl project set <project> --host <other host>" for each one.`,
    );
  }
  return success(true);
}
