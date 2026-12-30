import { z } from "zod";
import type { GateRules } from "../gate-rules";
import { defineKind, type RecordKind } from "./record-kind";

type GateReplacement = {
  workspaceId: string;
  operationId: string;
  projectId: string;
  network: string;
  subnet: string;
  image: string;
  newRules: GateRules;
  oldRules: GateRules;
  startedAt: number;
};

const gateRulesSchema: z.ZodType<GateRules> = z.union([
  z.strictObject({ mode: z.literal("public") }),
  z.strictObject({ mode: z.literal("allowlist"), allow: z.array(z.string()) }),
]);

const gateReplacementSchema: z.ZodType<GateReplacement> = z.strictObject({
  workspaceId: z.string(),
  operationId: z.string(),
  projectId: z.string(),
  network: z.string(),
  subnet: z.string(),
  image: z.string(),
  newRules: gateRulesSchema,
  oldRules: gateRulesSchema,
  startedAt: z.number(),
});

export const gateReplacement: RecordKind<GateReplacement> = defineKind<GateReplacement>({
  name: "gateReplacement",
  schema: gateReplacementSchema,
  key: (value) => [value.workspaceId],
});
