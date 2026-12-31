import { z } from "zod";
import { Bug } from "../../shared/bug";
import { Timestamp } from "./common";

export type StopCause = "failed_start" | "stop_command" | "removal_command";

export type MainEnd = {
  exitCode: number | null;
  outOfMemory: boolean;
  endedAt: number;
};

export type SetupMark =
  { state: "started" | "still_running" } | { state: "ended"; exitCode: number };

export type StartedImages = {
  workspace: string;
  helper: string;
  engine?: string;
};

export type LifecycleData = {
  taskPrompt: string;
  attempt: number;
  adopted: boolean;
  made?: true;
  promptTyped: boolean;
  stopCause?: StopCause;
  pendingExplanation?: string;
  setup?: SetupMark;
  setupNotice?: string;
  agentOp?: string;
  images?: StartedImages;
  mainEnd?: MainEnd;
  stateAt?: number;
};

const stopCauseSchema: z.ZodType<StopCause> = z.enum([
  "failed_start",
  "stop_command",
  "removal_command",
]);

const mainEndSchema: z.ZodType<MainEnd> = z.strictObject({
  exitCode: z.number().int().nullable(),
  outOfMemory: z.boolean(),
  endedAt: Timestamp,
});

const setupMarkSchema: z.ZodType<SetupMark> = z.union([
  z.strictObject({ state: z.enum(["started", "still_running"]) }),
  z.strictObject({ state: z.literal("ended"), exitCode: z.number().int() }),
]);

export const lifecycleDataSchema = z.strictObject({
  taskPrompt: z.string(),
  attempt: z.number().int().min(1),
  adopted: z.boolean(),
  made: z.literal(true).optional(),
  promptTyped: z.boolean(),
  stopCause: stopCauseSchema.optional(),
  pendingExplanation: z.string().optional(),
  setup: setupMarkSchema.optional(),
  setupNotice: z.string().optional(),
  agentOp: z.string().optional(),
  images: z
    .strictObject({
      workspace: z.string(),
      helper: z.string(),
      engine: z.string().optional(),
    })
    .optional(),
  mainEnd: mainEndSchema.optional(),
  stateAt: Timestamp.optional(),
}) as z.ZodType<LifecycleData>;

export function lifecycleOf(record: { lifecycle?: LifecycleData }): LifecycleData {
  if (record.lifecycle === undefined) {
    throw new Bug("the workspace record has no lifecycle data");
  }
  return record.lifecycle;
}
