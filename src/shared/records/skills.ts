import { z } from "zod";
import { RecordActor, SourcedText, Timestamp } from "./common";
import { LibrarySkillName, ShortId } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

const projectsSchema = z.union([z.array(ShortId), z.literal("all")]);

export const skillFileSchema = z.strictObject({
  path: z.string(),
  content: z.string(),
  executable: z.boolean(),
});

export type SkillFile = z.infer<typeof skillFileSchema>;

export const librarySkillSchema = z.strictObject({
  name: LibrarySkillName,
  description: SourcedText,
  source: z.string(),
  revision: z.string(),
  projects: projectsSchema,
  files: z.array(skillFileSchema),
});

export type LibrarySkillRecord = z.infer<typeof librarySkillSchema>;

export const librarySkillKind: RecordKind<LibrarySkillRecord> = defineKind<LibrarySkillRecord>({
  name: "librarySkill",
  schema: librarySkillSchema,
  key: (value) => [value.name],
});

export const skillRepositorySchema = z.strictObject({
  address: z.string(),
  commit: z.string(),
  projects: projectsSchema,
});

export type SkillRepositoryRecord = z.infer<typeof skillRepositorySchema>;

export const skillRepositoryKind: RecordKind<SkillRepositoryRecord> =
  defineKind<SkillRepositoryRecord>({
    name: "skillRepository",
    schema: skillRepositorySchema,
    key: (value) => [value.address],
  });

export const keptSkillSchema = z.strictObject({
  revision: z.string(),
  files: z.array(skillFileSchema),
});

export type KeptSkillRecord = z.infer<typeof keptSkillSchema>;

export const keptSkillKind: RecordKind<KeptSkillRecord> = defineKind<KeptSkillRecord>({
  name: "keptSkill",
  schema: keptSkillSchema,
  key: (value) => [value.revision],
});

export const skillDecisionSchema = z.strictObject({
  projectId: ShortId,
  revision: z.string(),
  approved: z.boolean(),
  by: RecordActor,
  at: Timestamp,
  reason: z.string().optional(),
});

export type SkillDecisionRecord = z.infer<typeof skillDecisionSchema>;

export const skillDecisionKind: RecordKind<SkillDecisionRecord> = defineKind<SkillDecisionRecord>({
  name: "skillDecision",
  schema: skillDecisionSchema,
  key: (value) => [value.projectId, value.revision],
  refs: (value) => [{ kind: "project", parts: [value.projectId] }],
});

export const givenSkillSchema = z.strictObject({
  workspaceId: ShortId,
  name: z.string(),
  revision: z.string(),
  by: RecordActor,
});

export type GivenSkillRecord = z.infer<typeof givenSkillSchema>;

export const givenSkillKind: RecordKind<GivenSkillRecord> = defineKind<GivenSkillRecord>({
  name: "givenSkill",
  schema: givenSkillSchema,
  key: (value) => [value.workspaceId, value.name],
  refs: (value) => [{ kind: "workspace", parts: [value.workspaceId] }],
});

export const assessmentSchema = z.strictObject({
  revision: z.string(),
  harness: z.string(),
  model: z.string(),
  at: Timestamp,
  result: z.string().optional(),
  findings: z.array(z.string()),
  progress: z.string().optional(),
});

export type AssessmentRecord = z.infer<typeof assessmentSchema>;

export const assessmentKind: RecordKind<AssessmentRecord> = defineKind<AssessmentRecord>({
  name: "assessment",
  schema: assessmentSchema,
  key: (value) => [value.revision],
});
