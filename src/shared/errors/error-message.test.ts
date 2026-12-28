import { describe, expect, test } from "bun:test";
import { Bug } from "../bug";
import { ERROR_CODES, type ErrorCode } from "./error-codes";
import { makeError, renderError } from "./error-message";

describe("error messages", () => {
  test("DGN-16: the three parts come in sequence and none is empty", () => {
    const body = makeError({
      code: "host-no-answer",
      outcome: "failure",
      what: 'The workspace "fix-timer" did not start.',
      cause: {
        known: true,
        text: 'the host "build-server" gave no answer in 10 seconds.',
      },
      next: 'make sure that the host is on. Then run "manamurl start fix-timer".',
      request: "7f3a9c",
    });

    expect(renderError(body)).toBe(
      [
        'The workspace "fix-timer" did not start.',
        'Cause: the host "build-server" gave no answer in 10 seconds.',
        'Next step: make sure that the host is on. Then run "manamurl start fix-timer".',
        "Code: host-no-answer. Request: 7f3a9c.",
      ].join("\n"),
    );

    expect(() =>
      makeError({
        code: "internal-error",
        outcome: "failure",
        what: "Something failed.",
        cause: { known: true, text: "A cause." },
        next: "",
        request: "7f3a9c",
      }),
    ).toThrow(Bug);
  });

  test("DGN-17: an unknown cause says so and names the request", () => {
    const body = makeError({
      code: "internal-error",
      outcome: "not known",
      what: "Something failed.",
      cause: { known: false },
      next: "Try again.",
      request: "7f3a9c",
    });

    expect(body.cause).toBe("The cause is not known. Request 7f3a9c has the details in the log.");
  });

  test("DGN-18: external text comes last as a quote", () => {
    const body = makeError({
      code: "engine-refused",
      outcome: "failure",
      what: "The engine refused the operation.",
      cause: { known: true, text: "The engine gave an error." },
      next: "Check the engine.",
      request: "7f3a9c",
      external: "a\nb",
    });

    const lines = renderError(body).split("\n");
    expect(lines.slice(-2)).toEqual(["> a", "> b"]);
    const codeLine = lines.findIndex((line) => line.startsWith("Code:"));
    expect(codeLine).toBeGreaterThanOrEqual(0);
    expect(codeLine).toBeLessThan(lines.length - 2);
  });

  test("DGN-19: no code of the snapshot changed", async () => {
    const path = new URL("./error-codes.snapshot.json", import.meta.url);
    const snapshot = JSON.parse(await Bun.file(path).text()) as Record<string, number>;

    expect(Object.keys(snapshot).length).toBeGreaterThanOrEqual(59);
    for (const [code, status] of Object.entries(snapshot)) {
      expect((ERROR_CODES as Record<ErrorCode, number>)[code as ErrorCode]).toBe(status);
    }
  });

  test("DGN-24: the five fields are separate", () => {
    const body = makeError({
      code: "parameter-not-valid",
      outcome: "failure",
      what: "The parameter is not valid.",
      cause: { known: true, text: "Its value is outside the limits." },
      next: "Correct the parameter.",
      request: "7f3a9c",
    });

    expect(Object.keys(body).sort()).toEqual(
      ["cause", "code", "next", "outcome", "request", "what"].sort(),
    );
  });
});
