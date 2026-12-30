import { z } from "zod";

const instanceSchema = z.string().regex(/^[0-9a-f]{32}$/);

export type StateChanges = {
  set: Record<string, unknown>;
  removed: string[];
};

export type StateEventData = {
  instance: string;
  revision: number;
  changes: StateChanges;
};

export const stateEventSchema: z.ZodType<StateEventData> = z.object({
  instance: instanceSchema,
  revision: z.number().int().min(1),
  changes: z.object({
    set: z.record(z.string(), z.unknown()),
    removed: z.array(z.string()),
  }),
});
