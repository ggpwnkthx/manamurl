import { z } from "zod";
import { RecordActor, Timestamp } from "./common";
import { DiscoveryId, HostId, ShortId, WorkspaceName } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

export const agentRunSchema = z.strictObject({
  workspaceId: DiscoveryId,
  runId: ShortId,
  harness: z.string(),
  harnessVersion: z.string(),
  model: z.string().optional(),
  startedAt: Timestamp,
  endedAt: Timestamp.optional(),
});

export type AgentRunRecord = z.infer<typeof agentRunSchema>;

export const agentRunKind: RecordKind<AgentRunRecord> = defineKind<AgentRunRecord>({
  name: "agentRun",
  schema: agentRunSchema,
  key: (value) => [value.workspaceId, value.runId],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

const auditCheckSchema = z.strictObject({
  name: z.string(),
  result: z.enum(["ok", "fail", "not_known"]),
  cause: z.string().optional(),
});

export const auditResultSchema = z.strictObject({
  workspaceId: DiscoveryId,
  at: Timestamp,
  checks: z.array(auditCheckSchema),
});

export type AuditResultRecord = z.infer<typeof auditResultSchema>;

export const auditResultKind: RecordKind<AuditResultRecord> = defineKind<AuditResultRecord>({
  name: "auditResult",
  schema: auditResultSchema,
  key: (value) => [value.workspaceId, String(value.at)],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const failedStartSchema = z.strictObject({
  workspaceId: DiscoveryId,
  at: Timestamp,
  explanation: z.string(),
});

export type FailedStartRecord = z.infer<typeof failedStartSchema>;

export const failedStartKind: RecordKind<FailedStartRecord> = defineKind<FailedStartRecord>({
  name: "failedStart",
  schema: failedStartSchema,
  key: (value) => [value.workspaceId, String(value.at)],
});

export const removalSchema = z.strictObject({
  id: DiscoveryId,
  name: WorkspaceName,
  projectId: DiscoveryId,
  hostId: HostId,
  state: z.string(),
  by: RecordActor,
  why: z.string().optional(),
  at: Timestamp,
  taskId: ShortId.optional(),
  saved: z.string().optional(),
  omitted: z.array(z.string()),
  lossConfirmed: z.boolean(),
  hostLost: z.boolean(),
});

export type RemovalRecord = z.infer<typeof removalSchema>;

export const removalKind: RecordKind<RemovalRecord> = defineKind<RemovalRecord>({
  name: "removal",
  schema: removalSchema,
  key: (value) => [value.id],
});
