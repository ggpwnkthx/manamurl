import { z } from "zod";
import { Bug } from "../../shared/bug";
import factsFile from "./claude-facts.json";

const factSourceSchema = z.enum(["help", "run", "documentation"]);

const factSchema = z
  .object({
    value: z.unknown(),
    source: factSourceSchema,
  })
  .strict();

export const claudeFactsSchema = z
  .object({
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    readAt: z.iso.datetime(),
    values: z
      .object({
        npm: factSchema,
        bin: factSchema,
        args: factSchema,
        resume: factSchema,
        modelFlag: factSchema,
        answerArgs: factSchema,
        permissionArgs: factSchema,
        skills: factSchema,
        memory: factSchema,
        settings: factSchema,
        credentials: factSchema,
        transcripts: factSchema,
        keyVariable: factSchema,
        accountVariable: factSchema,
        baseUrlVariable: factSchema,
        noUpdateEnv: factSchema,
        noPermissionQuestionSetting: factSchema,
        domains: factSchema,
        endOfOptions: factSchema,
        firstStartFile: factSchema,
      })
      .strict(),
  })
  .strict();

export const claudeFacts = claudeFactsSchema.parse(factsFile);

export type ClaudeFactName = keyof typeof claudeFacts.values;

export function claudeFact<T>(name: ClaudeFactName, schema: z.ZodType<T>): T {
  const parsed = schema.safeParse(claudeFacts.values[name].value);
  if (!parsed.success) {
    throw new Bug(`claude fact "${name}" does not match its schema`);
  }
  return parsed.data;
}
