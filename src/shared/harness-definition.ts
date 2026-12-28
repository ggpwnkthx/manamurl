import { z } from "zod";
import { HarnessId } from "./records/identifiers";

const promptSchema = z.discriminatedUnion("via", [
  z.strictObject({ via: z.literal("arg") }),
  z.strictObject({ via: z.literal("flag"), flag: z.string() }),
  z.strictObject({ via: z.literal("type") }),
]);

const answerSchema = z.strictObject({
  args: z.array(z.string()),
  hosts: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
});

const harnessDefinitionObject = z.strictObject({
  id: HarnessId,
  name: z.string().optional(),
  about: z.string().optional(),
  npm: z.string().optional(),
  install: z.string().optional(),
  bin: z.string().optional(),
  args: z.array(z.string()).optional(),
  prompt: promptSchema.optional(),
  resume: z.array(z.string()).optional(),
  modelFlag: z.string().optional(),
  switches: z.boolean().optional(),
  status: z.enum(["claude", "codex", "generic"]).optional(),
  accounts: z.record(z.string(), z.unknown()).optional(),
  secrets: z.array(z.string()).optional(),
  credentials: z.array(z.string()).optional(),
  login: z.record(z.string(), z.unknown()).optional(),
  signIn: z.record(z.string(), z.unknown()).optional(),
  domains: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
  seed: z.record(z.string(), z.string()).optional(),
  skills: z.string().optional(),
  skillRefresh: z.record(z.string(), z.unknown()).optional(),
  memory: z.string().optional(),
  answer: answerSchema.optional(),
});

export type HarnessDefinition = z.infer<typeof harnessDefinitionObject>;

export const harnessDefinitionSchema: z.ZodType<HarnessDefinition> = harnessDefinitionObject;
