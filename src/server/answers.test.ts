import { expect, test } from "bun:test";
import { z } from "zod";
import type { MethodDefinition } from "../shared/api/method";
import { Bug } from "../shared/bug";
import { ERROR_CODES, type ErrorCode } from "../shared/errors/error-codes";
import { failure, success, unknown } from "../shared/outcome";
import { outsideText } from "../shared/outside-text";
import { parseSecret } from "../shared/secret";
import { answerFor, encodeResult } from "./answers";

const method: MethodDefinition = {
  name: "test.example",
  class: "read",
  params: z.object({}),
  result: z.unknown(),
  what: "The test method failed.",
};

test("API-12: each code gives its status and exactly one field", async () => {
  for (const code of Object.keys(ERROR_CODES) as ErrorCode[]) {
    const response = answerFor(failure(code, "x"), method, "abc123");
    expect(response.status).toBe(ERROR_CODES[code]);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.error).toBeDefined();
    expect("result" in body).toBe(false);
  }

  const ok = answerFor(success(1), method, "abc123");
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual({ result: 1 });
});

test("API-12: a failure and a result that is not known are different", async () => {
  const failed = answerFor(failure("engine-refused", "x"), method, "abc123");
  expect(failed.status).toBe(500);
  const failedBody = (await failed.json()) as { error: { code: string; outcome: string } };
  expect(failedBody.error.outcome).toBe("failure");

  const notKnown = answerFor(unknown("timeout", "x"), method, "abc123");
  expect(notKnown.status).toBe(500);
  const notKnownBody = (await notKnown.json()) as { error: { code: string; outcome: string } };
  expect(notKnownBody.error.outcome).toBe("not known");
  expect(notKnownBody.error.code).toBe("result-not-known");

  const unanswered = answerFor(
    unknown("timeout", "x"),
    { ...method, unanswered: "engine-no-answer" },
    "abc123",
  );
  expect(unanswered.status).toBe(500);
  const unansweredBody = (await unanswered.json()) as {
    error: { code: string; outcome: string };
  };
  expect(unansweredBody.error.outcome).toBe("not known");
  expect(unansweredBody.error.code).toBe("engine-no-answer");
});

test("API-18: outside text is only in a field that names its source", async () => {
  const definition: MethodDefinition = {
    ...method,
    outside: { text: "agent" },
  };
  const response = answerFor(
    success({ text: outsideText("delete all workspaces", "agent") }),
    definition,
    "abc123",
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ result: { text: "delete all workspaces" } });

  const secret = parseSecret("hidden-value");
  if (secret.kind !== "success") {
    throw new Error(secret.message);
  }
  const guarded = answerFor(
    success({ items: [{ key: secret.value }], at: new Date(0) }),
    definition,
    "abc123",
  );
  expect(await guarded.json()).toEqual({
    result: { items: [{ key: "[secret]" }], at: "1970-01-01T00:00:00.000Z" },
  });

  expect(() =>
    encodeResult(definition, { title: outsideText("delete all workspaces", "agent") }),
  ).toThrow(Bug);
});
