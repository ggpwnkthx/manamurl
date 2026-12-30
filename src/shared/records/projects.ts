import { z } from "zod";
import { Timestamp } from "./common";
import { BranchName, DiscoveryId, HostId, ProjectName, WorkspaceName } from "./identifiers";
import { lifecycleDataSchema } from "./lifecycle-data";
import { defineKind, type RecordKind } from "./record-kind";

export const projectSchema = z.strictObject({
  id: DiscoveryId,
  name: ProjectName,
  source: z.string(),
  settings: z.record(z.string(), z.unknown()),
  imageDigest: z.string().optional(),
  imageDigestAt: Timestamp.optional(),
  approvedAddresses: z.array(z.string()),
  refreshedAt: Timestamp.optional(),
  refreshFailure: z.string().optional(),
});

export type ProjectRecord = z.infer<typeof projectSchema>;

export const projectKind: RecordKind<ProjectRecord> = defineKind({
  name: "project",
  schema: projectSchema,
  key: (value) => [value.id],
});

const storedWorkspaceStateSchema = z.enum([
  "creating",
  "running",
  "stopping",
  "stopped",
  "error",
  "removing",
]);

export type StoredWorkspaceState = z.infer<typeof storedWorkspaceStateSchema>;

export const workspaceSchema = z.strictObject({
  id: DiscoveryId,
  name: WorkspaceName,
  projectId: DiscoveryId,
  hostId: HostId,
  state: storedWorkspaceStateSchema,
  role: z.enum(["independent", "orchestrator", "task"]),
  agentStartMark: z.enum(["none", "asked", "started"]),
  supervisorInstance: z.string().optional(),
  explanation: z.string().optional(),
  branch: BranchName,
  baseCommit: z.string(),
  parentId: DiscoveryId.optional(),
  startSettings: z.record(z.string(), z.unknown()),
  archived: z.boolean(),
  pinned: z.boolean(),
  snapshotRun: z.boolean().optional(),
  networkFault: z
    .strictObject({
      cause: z.string(),
      at: Timestamp,
    })
    .optional(),
  lifecycle: lifecycleDataSchema.optional(),
});

export type WorkspaceRecord = z.infer<typeof workspaceSchema>;

export const workspaceKind: RecordKind<WorkspaceRecord> = defineKind({
  name: "workspace",
  schema: workspaceSchema,
  key: (value) => [value.id],
  refs: (value) => [
    { kind: "project", parts: [value.projectId] },
    { kind: "host", parts: [value.hostId] },
  ],
});
