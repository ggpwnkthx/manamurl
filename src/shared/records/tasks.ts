import { z } from "zod";
import { RecordActor, Timestamp } from "./common";
import { HostId, ShortId, WorkspaceName } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

export const goalSchema = z.strictObject({
  projectId: ShortId,
  id: ShortId,
  text: z.string(),
  progress: z.string(),
});

export type GoalRecord = z.infer<typeof goalSchema>;

export const goalKind: RecordKind<GoalRecord> = defineKind<GoalRecord>({
  name: "goal",
  schema: goalSchema,
  key: (value) => [value.projectId, value.id],
  refs: (value) => [{ kind: "project", parts: [value.projectId] }],
});

export const taskSchema = z.strictObject({
  projectId: ShortId,
  id: ShortId,
  name: WorkspaceName,
  prompt: z.string(),
  status: z.string(),
  position: z.number().int().min(0),
  dependencies: z.array(ShortId),
  reasons: z.array(ShortId),
  currentAttempt: z.number().int().min(1).optional(),
  historyCut: z.boolean().optional(),
});

export type TaskRecord = z.infer<typeof taskSchema>;

export const taskKind: RecordKind<TaskRecord> = defineKind<TaskRecord>({
  name: "task",
  schema: taskSchema,
  key: (value) => [value.projectId, value.id],
  refs: (value) => [
    { kind: "project", parts: [value.projectId] },
    ...value.dependencies.map((id) => ({ kind: "task", parts: [value.projectId, id] })),
    ...value.reasons.map((id) => ({ kind: "task", parts: [value.projectId, id] })),
  ],
});

export const attemptSchema = z.strictObject({
  projectId: ShortId,
  taskId: ShortId,
  number: z.number().int().min(1),
  hostId: HostId,
  harness: z.string(),
  model: z.string().optional(),
  skills: z.array(z.string()),
  result: z.string().optional(),
  workspaceId: ShortId.optional(),
});

export type AttemptRecord = z.infer<typeof attemptSchema>;

export const attemptKind: RecordKind<AttemptRecord> = defineKind<AttemptRecord>({
  name: "attempt",
  schema: attemptSchema,
  key: (value) => [value.projectId, value.taskId, String(value.number)],
  refs: (value) => [{ kind: "task", parts: [value.projectId, value.taskId] }],
});

export const taskEventSchema = z.strictObject({
  projectId: ShortId,
  taskId: ShortId,
  number: z.number().int().min(1),
  at: Timestamp,
  by: RecordActor,
  type: z.string(),
  evidence: z.string().optional(),
  testException: z.boolean(),
});

export type TaskEventRecord = z.infer<typeof taskEventSchema>;

export const taskEventKind: RecordKind<TaskEventRecord> = defineKind<TaskEventRecord>({
  name: "taskEvent",
  schema: taskEventSchema,
  key: (value) => [value.projectId, value.taskId, String(value.number)],
  refs: (value) => [{ kind: "task", parts: [value.projectId, value.taskId] }],
});
