import { z } from "zod";
import type { OutsideSource } from "../outside-text";

export const Timestamp: z.ZodType<number> = z.number().int().min(0);

const sourcedTextSchema = z.strictObject({
  text: z.string(),
  source: z.enum(["agent", "repository", "skill", "web_page", "service"]),
});

export type SourcedText = { text: string; source: OutsideSource };

export const SourcedText: z.ZodType<SourcedText> = sourcedTextSchema;

const recordActorSchema = z.strictObject({
  kind: z.enum(["person", "agent", "orchestrator", "automatic"]),
  workspaceId: z.string().optional(),
  name: z.string().optional(),
  via: z.string().optional(),
});

export type RecordActor = z.infer<typeof recordActorSchema>;

export const RecordActor: z.ZodType<RecordActor> = recordActorSchema;
