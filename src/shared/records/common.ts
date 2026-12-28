import { z } from "zod";

export const Timestamp: z.ZodType<number> = z.number().int().min(0);

const recordActorSchema = z.strictObject({
  kind: z.enum(["person", "agent", "orchestrator", "automatic"]),
  workspaceId: z.string().optional(),
  name: z.string().optional(),
  via: z.string().optional(),
});

export type RecordActor = z.infer<typeof recordActorSchema>;

export const RecordActor: z.ZodType<RecordActor> = recordActorSchema;
