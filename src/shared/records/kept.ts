import { z } from "zod";
import { RecordActor, Timestamp } from "./common";
import { ShortId } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

export const keptTextSchema = z.strictObject({
  workspaceId: ShortId,
  number: z.number().int().min(0),
  author: z.string(),
  type: z.string(),
  at: Timestamp,
  text: z.string(),
  olderAbsent: z.boolean(),
});

export type KeptTextRecord = z.infer<typeof keptTextSchema>;

export const keptTextKind: RecordKind<KeptTextRecord> = defineKind({
  name: "keptText",
  schema: keptTextSchema,
  key: (value) => [value.workspaceId, String(value.number)],
});

export const ownWordsSchema = z.strictObject({
  workspaceId: ShortId,
  turn: z.number().int().min(0),
  text: z.string(),
  at: Timestamp,
});

export type OwnWordsRecord = z.infer<typeof ownWordsSchema>;

export const ownWordsKind: RecordKind<OwnWordsRecord> = defineKind({
  name: "ownWords",
  schema: ownWordsSchema,
  key: (value) => [value.workspaceId, String(value.turn)],
});

export const activityEventSchema = z.strictObject({
  workspaceId: ShortId,
  number: z.number().int().min(0),
  type: z.string(),
  at: Timestamp,
  by: RecordActor,
  data: z.record(z.string(), z.unknown()),
});

export type ActivityEventRecord = z.infer<typeof activityEventSchema>;

export const activityEventKind: RecordKind<ActivityEventRecord> = defineKind({
  name: "activityEvent",
  schema: activityEventSchema,
  key: (value) => [value.workspaceId, String(value.number)],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const seenMarkSchema = z.strictObject({
  workspaceId: ShortId,
  turn: z.number().int().min(0),
  at: Timestamp,
});

export type SeenMarkRecord = z.infer<typeof seenMarkSchema>;

export const seenMarkKind: RecordKind<SeenMarkRecord> = defineKind({
  name: "seenMark",
  schema: seenMarkSchema,
  key: (value) => [value.workspaceId],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const reviewNoteSchema = z.strictObject({
  workspaceId: ShortId,
  id: ShortId,
  file: z.string(),
  line: z.number().int().min(0),
  version: z.string(),
  lineText: z.string(),
  text: z.string(),
  deliveryStatus: z.string(),
});

export type ReviewNoteRecord = z.infer<typeof reviewNoteSchema>;

export const reviewNoteKind: RecordKind<ReviewNoteRecord> = defineKind({
  name: "reviewNote",
  schema: reviewNoteSchema,
  key: (value) => [value.workspaceId, value.id],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const testRunSchema = z.strictObject({
  workspaceId: ShortId,
  id: ShortId,
  command: z.string(),
  commit: z.string(),
  uncommitted: z.boolean(),
  state: z.string(),
  startedAt: Timestamp,
  endedAt: Timestamp.optional(),
  failedTests: z.array(z.string()),
  output: z.string(),
});

export type TestRunRecord = z.infer<typeof testRunSchema>;

export const testRunKind: RecordKind<TestRunRecord> = defineKind({
  name: "testRun",
  schema: testRunSchema,
  key: (value) => [value.workspaceId, value.id],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});
