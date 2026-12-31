import { workspaceKind } from "../../shared/records/projects";
import type { Store } from "../store/store";

export function countRunningOfProject(store: Store, projectId: string): number {
  return store
    .list(workspaceKind)
    .filter((stored) => stored.value.projectId === projectId && stored.value.state === "running")
    .length;
}
