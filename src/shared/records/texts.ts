import { z } from "zod";
import { RecordActor, Timestamp } from "./common";
import { ShortId } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

const projectsSchema = z.union([z.literal("all"), z.array(ShortId)]);

const templateSchema = z.strictObject({
  id: ShortId,
  name: z.string().min(1),
  projects: projectsSchema,
  text: z.string(),
});

export type TemplateRecord = {
  id: string;
  name: string;
  projects: string[] | "all";
  text: string;
};

export const templateKind: RecordKind<TemplateRecord> = defineKind<TemplateRecord>({
  name: "template",
  schema: templateSchema as z.ZodType<TemplateRecord>,
  key: (value) => [value.id],
});

const savedCommandSchema = z.strictObject({
  id: ShortId,
  name: z.string().min(1),
  projects: projectsSchema,
  text: z.string(),
  atStart: z.boolean(),
});

export type SavedCommandRecord = {
  id: string;
  name: string;
  projects: string[] | "all";
  text: string;
  atStart: boolean;
};

export const savedCommandKind: RecordKind<SavedCommandRecord> = defineKind<SavedCommandRecord>({
  name: "savedCommand",
  schema: savedCommandSchema as z.ZodType<SavedCommandRecord>,
  key: (value) => [value.id],
});

const scheduleSchemaBase = z.strictObject({
  id: ShortId,
  projectId: ShortId,
  cron: z.string().optional(),
  at: Timestamp.optional(),
  action: z.string(),
  text: z.string(),
  workspaceId: ShortId.optional(),
  on: z.boolean(),
  offCause: z.string().optional(),
});

const scheduleSchema = scheduleSchemaBase.refine(
  (value) => (value.cron !== undefined) !== (value.at !== undefined),
  {
    message: "a schedule has a cron expression or one time",
  },
) as z.ZodType<ScheduleRecord>;

export type ScheduleRecord = {
  id: string;
  projectId: string;
  cron?: string;
  at?: number;
  action: string;
  text: string;
  workspaceId?: string;
  on: boolean;
  offCause?: string;
};

export const scheduleKind: RecordKind<ScheduleRecord> = defineKind<ScheduleRecord>({
  name: "schedule",
  schema: scheduleSchema,
  key: (value) => [value.projectId, value.id],
  refs: (value) => [{ kind: "project", parts: [value.projectId] }],
});

const scheduleRunSchema = z.strictObject({
  projectId: ShortId,
  scheduleId: ShortId,
  at: Timestamp,
  result: z.string(),
  cause: z.string().optional(),
  missed: z.number().int().min(0),
});

export type ScheduleRunRecord = {
  projectId: string;
  scheduleId: string;
  at: number;
  result: string;
  cause?: string;
  missed: number;
};

export const scheduleRunKind: RecordKind<ScheduleRunRecord> = defineKind<ScheduleRunRecord>({
  name: "scheduleRun",
  schema: scheduleRunSchema as z.ZodType<ScheduleRunRecord>,
  key: (value) => [value.projectId, value.scheduleId, String(value.at)],
  refs: (value) => [{ kind: "schedule", parts: [value.projectId, value.scheduleId] }],
});

const settingSchema = z.strictObject({
  name: z.string().min(1),
  value: z.unknown(),
});

export const settingKind: RecordKind<{ name: string; value: unknown }> = defineKind<{
  name: string;
  value: unknown;
}>({
  name: "setting",
  schema: settingSchema as z.ZodType<{ name: string; value: unknown }>,
  key: (value) => [value.name],
});

const confirmationRequestSchema = z.strictObject({
  id: ShortId,
  method: z.string(),
  parameters: z.unknown(),
  effect: z.string(),
  endsAt: Timestamp,
  decision: z.enum(["approved", "refused"]).optional(),
  by: RecordActor.optional(),
  reason: z.string().optional(),
});

export type ConfirmationRequestRecord = {
  id: string;
  method: string;
  parameters: unknown;
  effect: string;
  endsAt: number;
  decision?: "approved" | "refused";
  by?: RecordActor;
  reason?: string;
};

export const confirmationRequestKind: RecordKind<ConfirmationRequestRecord> =
  defineKind<ConfirmationRequestRecord>({
    name: "confirmationRequest",
    schema: confirmationRequestSchema as z.ZodType<ConfirmationRequestRecord>,
    key: (value) => [value.id],
  });
