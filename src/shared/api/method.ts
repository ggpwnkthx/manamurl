import type { z } from "zod";
import { Bug } from "../bug";
import type { ErrorCode } from "../errors/error-codes";
import type { Outcome } from "../outcome";
import type { OutsideSource } from "../outside-text";

export type MethodClass = "read" | "record" | "host" | "external" | "delivery";

export type MethodDefinition = {
  name: string;
  class: MethodClass;
  params: z.ZodType;
  result: z.ZodType;
  what: string;
  unanswered?: ErrorCode;
  outside?: Record<string, OutsideSource>;
};

export type CallContext = { request: string; client: string; operation?: string };

export interface CallTarget {
  call(method: string, params: unknown, context: CallContext): Promise<Outcome<unknown, ErrorCode>>;
}

export const METHODS: Map<string, MethodDefinition> = new Map();

export function defineMethod(definition: MethodDefinition): MethodDefinition {
  if (METHODS.has(definition.name)) {
    throw new Bug(`The method ${definition.name} is defined two times.`);
  }
  METHODS.set(definition.name, definition);
  return definition;
}
