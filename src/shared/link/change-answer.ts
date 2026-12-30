import { z } from "zod";

export type ChangeAnswer =
  { state: "done"; result: unknown } | { state: "not_known"; message: string };

export const changeAnswerSchema: z.ZodType<ChangeAnswer> = z.discriminatedUnion("state", [
  z.object({ state: z.literal("done"), result: z.unknown() }),
  z.object({ state: z.literal("not_known"), message: z.string() }),
]);
