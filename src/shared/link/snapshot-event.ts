import { z } from "zod";

export type SnapshotResult =
  { ok: true; ref: string; complete: boolean; omitted: string[] } | { ok: false; message: string };

export type SnapshotEvent = {
  operation: string;
  bytesExamined: number;
  bytesSaved: number;
  result?: SnapshotResult;
};

const snapshotResultSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    ref: z.string(),
    complete: z.boolean(),
    omitted: z.array(z.string()),
  }),
  z.object({
    ok: z.literal(false),
    message: z.string(),
  }),
]);

export const snapshotEventSchema: z.ZodType<SnapshotEvent> = z
  .object({
    operation: z.string(),
    bytesExamined: z.number().min(0),
    bytesSaved: z.number().min(0),
    result: snapshotResultSchema.optional(),
  })
  .transform((value): SnapshotEvent => {
    const event: SnapshotEvent = {
      operation: value.operation,
      bytesExamined: value.bytesExamined,
      bytesSaved: value.bytesSaved,
    };
    if (value.result !== undefined) {
      event.result = value.result;
    }
    return event;
  });
