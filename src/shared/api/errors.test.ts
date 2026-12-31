import { expect, test } from "bun:test";
import { ERROR_CODES } from "../errors/error-codes";
import { apiErrorSchema, NEXT_STEP } from "./errors";

test("API-12 DGN-16: each code has a next step and the schema has the fields of table 27", () => {
  expect(Object.keys(NEXT_STEP).sort()).toEqual(Object.keys(ERROR_CODES).sort());
  for (const sentence of Object.values(NEXT_STEP)) {
    expect(sentence.trim().length).toBeGreaterThan(0);
  }

  const valid = {
    what: "The workspace did not start.",
    cause: "The host gave no answer.",
    next: "Try again.",
    code: "host-no-answer",
    outcome: "failure",
    request: "abc123",
  };
  expect(apiErrorSchema.safeParse(valid).success).toBe(true);
  expect(apiErrorSchema.safeParse({ ...valid, code: "not-an-error-code" }).success).toBe(false);

  for (const field of ["what", "cause", "next", "code", "outcome", "request"]) {
    const missing: Record<string, unknown> = { ...valid };
    delete missing[field];
    expect(apiErrorSchema.safeParse(missing).success).toBe(false);
  }
});
