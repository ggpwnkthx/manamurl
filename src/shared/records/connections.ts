import { z } from "zod";
import { Timestamp } from "./common";
import { BranchName, ShortId, WorkspaceName } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

const portSchema = z.number().int().min(1).max(65535);

export const forwardSchema = z.strictObject({
  workspaceId: ShortId,
  port: portSchema,
  localPort: portSchema,
  closedByPerson: z.boolean(),
});

export type ForwardRecord = z.infer<typeof forwardSchema>;

export const forwardKind: RecordKind<ForwardRecord> = defineKind<ForwardRecord>({
  name: "forward",
  schema: forwardSchema,
  key: (value) => [value.workspaceId, String(value.port)],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const previewSchema = z.strictObject({
  workspaceId: ShortId,
  port: portSchema,
  address: z.string(),
});

export type PreviewRecord = z.infer<typeof previewSchema>;

export const previewKind: RecordKind<PreviewRecord> = defineKind<PreviewRecord>({
  name: "preview",
  schema: previewSchema,
  key: (value) => [value.workspaceId, String(value.port)],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const publishedBranchSchema = z.strictObject({
  workspaceId: ShortId,
  branch: BranchName,
  commit: z.string(),
});

export type PublishedBranchRecord = z.infer<typeof publishedBranchSchema>;

export const publishedBranchKind: RecordKind<PublishedBranchRecord> =
  defineKind<PublishedBranchRecord>({
    name: "publishedBranch",
    schema: publishedBranchSchema,
    key: (value) => [value.workspaceId, value.branch],
    refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
  });

export const pullRequestSchema = z.strictObject({
  workspaceId: ShortId,
  branch: BranchName,
  number: z.number().int().min(1),
  address: z.string(),
  state: z.string(),
  stateAt: Timestamp,
});

export type PullRequestRecord = z.infer<typeof pullRequestSchema>;

export const pullRequestKind: RecordKind<PullRequestRecord> = defineKind<PullRequestRecord>({
  name: "pullRequest",
  schema: pullRequestSchema,
  key: (value) => [value.workspaceId, value.branch],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const deviceSchema = z.strictObject({
  identity: ShortId,
  name: WorkspaceName,
  devicePort: portSchema,
  additionalIdentities: z.array(ShortId),
});

export type DeviceRecord = z.infer<typeof deviceSchema>;

export const deviceKind: RecordKind<DeviceRecord> = defineKind<DeviceRecord>({
  name: "device",
  schema: deviceSchema,
  key: (value) => [value.identity],
});

export const devicePermissionSchema = z.strictObject({
  device: ShortId,
  scope: z.enum(["project", "workspace"]),
  scopeId: ShortId,
  decision: z.enum(["allow", "deny"]),
  suspended: z.boolean(),
});

export type DevicePermissionRecord = z.infer<typeof devicePermissionSchema>;

export const devicePermissionKind: RecordKind<DevicePermissionRecord> =
  defineKind<DevicePermissionRecord>({
    name: "devicePermission",
    schema: devicePermissionSchema,
    key: (value) => [value.device, value.scope, value.scopeId],
    refs: (value) => [
      { kind: "device", parts: [value.device] },
      { kind: value.scope, parts: [value.scopeId] },
    ],
  });
