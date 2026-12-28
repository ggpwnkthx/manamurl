import { z } from "zod";
import type { UnknownCause } from "../outcome";
import { OperationId } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

export type StoredOperation = {
  id: string;
  method: string;
  object: string;
  paramsHash: string;
  state: "intended" | "success" | "failure" | "not_known";
  startedAt: number;
  endedAt?: number;
  result?: unknown;
  reason?: string;
  cause?: UnknownCause;
  message?: string;
  externalText?: string;
};

const UNKNOWN_CAUSES = [
  "timeout",
  "interrupted",
  "connection_lost",
  "no_engine_program",
  "no_engine_service",
  "bad_answer",
  "error_text_not_known",
  "no_answer",
] as const satisfies readonly UnknownCause[];

const operationSchema = z.strictObject({
  id: OperationId,
  method: z.string(),
  object: z.string(),
  paramsHash: z.string(),
  state: z.enum(["intended", "success", "failure", "not_known"]),
  startedAt: z.number(),
  endedAt: z.number().optional(),
  result: z.unknown().optional(),
  reason: z.string().optional(),
  cause: z.enum(UNKNOWN_CAUSES).optional(),
  message: z.string().optional(),
  externalText: z.string().optional(),
}) as z.ZodType<StoredOperation>;

export const OPERATION: RecordKind<StoredOperation> = defineKind<StoredOperation>({
  name: "operation",
  schema: operationSchema,
  key: (value) => [value.id],
});
