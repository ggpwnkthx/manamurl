import { z } from "zod";
import { RecordActor, SourcedText, Timestamp } from "./common";
import { BranchName, LongId, ShortId } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

export const queueEntrySchema = z.strictObject({
  workspaceId: ShortId,
  id: LongId,
  text: z.string(),
  source: RecordActor,
  position: z.number().int().min(0),
  at: Timestamp,
  sendNow: z.boolean(),
  deliveryId: z.string().optional(),
  deliveryStatus: z.string(),
});

export type QueueEntryRecord = z.infer<typeof queueEntrySchema>;

export const queueEntryKind: RecordKind<QueueEntryRecord> = defineKind<QueueEntryRecord>({
  name: "queueEntry",
  schema: queueEntrySchema,
  key: (value) => [value.workspaceId, value.id],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const queueStatusSchema = z.strictObject({
  workspaceId: ShortId,
  paused: z.boolean(),
});

export type QueueStatusRecord = z.infer<typeof queueStatusSchema>;

export const queueStatusKind: RecordKind<QueueStatusRecord> = defineKind<QueueStatusRecord>({
  name: "queueStatus",
  schema: queueStatusSchema,
  key: (value) => [value.workspaceId],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const agentMessageSchema = z.strictObject({
  receiverId: ShortId,
  id: LongId,
  text: SourcedText,
  source: RecordActor,
  at: Timestamp,
  group: z.string().optional(),
});

export type AgentMessageRecord = z.infer<typeof agentMessageSchema>;

export const agentMessageKind: RecordKind<AgentMessageRecord> = defineKind<AgentMessageRecord>({
  name: "agentMessage",
  schema: agentMessageSchema,
  key: (value) => [value.receiverId, value.id],
  refs: (value) => [{ kind: "workspace", parts: [value.receiverId] }],
});

export const questionSchema = z.strictObject({
  senderId: ShortId,
  id: LongId,
  text: SourcedText,
  receiverId: ShortId,
  at: Timestamp,
  answer: z.string().optional(),
  delivered: z.boolean(),
});

export type QuestionRecord = z.infer<typeof questionSchema>;

export const questionKind: RecordKind<QuestionRecord> = defineKind<QuestionRecord>({
  name: "question",
  schema: questionSchema,
  key: (value) => [value.senderId, value.id],
  refs: (value) => [{ kind: "workspace", parts: [value.senderId] }],
});

export const reportSchema = z.strictObject({
  senderId: ShortId,
  number: z.number().int().min(1),
  text: SourcedText,
  receiverId: ShortId,
  at: Timestamp,
  received: z.boolean(),
});

export type ReportRecord = z.infer<typeof reportSchema>;

export const reportKind: RecordKind<ReportRecord> = defineKind<ReportRecord>({
  name: "report",
  schema: reportSchema,
  key: (value) => [value.senderId, String(value.number)],
  refs: (value) => [{ kind: "workspace", parts: [value.senderId] }],
});

export const publicationRequestSchema = z.strictObject({
  workspaceId: ShortId,
  id: LongId,
  commit: z.string(),
  branch: BranchName,
  title: z.string(),
  body: z.string(),
  at: Timestamp,
  decision: z.enum(["approved", "refused"]).optional(),
  by: RecordActor.optional(),
  reason: z.string().optional(),
});

export type PublicationRequestRecord = z.infer<typeof publicationRequestSchema>;

export const publicationRequestKind: RecordKind<PublicationRequestRecord> =
  defineKind<PublicationRequestRecord>({
    name: "publicationRequest",
    schema: publicationRequestSchema,
    key: (value) => [value.workspaceId, value.id],
    refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
  });
