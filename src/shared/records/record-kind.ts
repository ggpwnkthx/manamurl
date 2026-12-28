import type { z } from "zod";

export type RecordKey = {
  readonly kind: string;
  readonly parts: readonly string[];
};

export interface RecordKind<T> {
  readonly name: string;
  readonly schema: z.ZodType<T>;
  key(value: T): readonly string[];
  refs(value: T): readonly RecordKey[];
}

export function defineKind<T>(definition: {
  name: string;
  schema: z.ZodType<T>;
  key: (value: T) => readonly string[];
  refs?: (value: T) => readonly RecordKey[];
}): RecordKind<T> {
  return {
    name: definition.name,
    schema: definition.schema,
    key: (value) => definition.key(value),
    refs: (value) => (definition.refs === undefined ? [] : definition.refs(value)),
  };
}
