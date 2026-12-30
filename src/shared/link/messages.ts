import { z } from "zod";
import { failure, type Outcome, success } from "../outcome";

export type LinkMessage =
  | { t: "req"; id: number; m: string; p: unknown }
  | { t: "res"; id: number; ok: true; r: unknown }
  | { t: "res"; id: number; ok: false; e: string }
  | { t: "evt"; e: string; d: unknown };

const requestSchema = z.object({
  t: z.literal("req"),
  id: z.number().int().min(1),
  m: z.string(),
  p: z.unknown(),
});

const successResponseSchema = z.object({
  t: z.literal("res"),
  id: z.number().int().min(1),
  ok: z.literal(true),
  r: z.unknown(),
});

const errorResponseSchema = z.object({
  t: z.literal("res"),
  id: z.number().int().min(1),
  ok: z.literal(false),
  e: z.string(),
});

const eventSchema = z.object({
  t: z.literal("evt"),
  e: z.string(),
  d: z.unknown(),
});

const BAD_MESSAGE_TEXT = "the link message does not have the form of table 3";

export function parseMessage(value: unknown): Outcome<LinkMessage, "bad_message"> {
  const bad = () => failure("bad_message", BAD_MESSAGE_TEXT);
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return bad();
  }
  const record = value as Record<string, unknown>;
  if (record.t === "req") {
    const result = requestSchema.safeParse(value);
    if (!result.success || !("id" in record) || !("m" in record) || !("p" in record)) {
      return bad();
    }
    return success({
      t: "req",
      id: result.data.id,
      m: result.data.m,
      p: result.data.p,
    });
  }
  if (record.t === "res") {
    if (record.ok === true) {
      const result = successResponseSchema.safeParse(value);
      if (!result.success || !("r" in record)) return bad();
      return success({
        t: "res",
        id: result.data.id,
        ok: true,
        r: result.data.r,
      });
    }
    if (record.ok === false) {
      const result = errorResponseSchema.safeParse(value);
      if (!result.success || !("e" in record)) return bad();
      return success({
        t: "res",
        id: result.data.id,
        ok: false,
        e: result.data.e,
      });
    }
    return bad();
  }
  if (record.t === "evt") {
    const result = eventSchema.safeParse(value);
    if (!result.success || !("e" in record) || !("d" in record)) return bad();
    return success({
      t: "evt",
      e: result.data.e,
      d: result.data.d,
    });
  }
  return bad();
}
