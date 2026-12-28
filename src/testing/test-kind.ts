import { z } from "zod";
import { defineKind } from "../shared/records/record-kind";

export const TEST_KIND = defineKind({
  name: "test",
  schema: z.strictObject({
    id: z.string(),
    text: z.string(),
    count: z.number(),
  }),
  key: (value) => [value.id],
});

export const TEST_REMOVAL_KIND = defineKind({
  name: "test_removal",
  schema: z.strictObject({
    id: z.string(),
  }),
  key: (value) => [value.id],
});
