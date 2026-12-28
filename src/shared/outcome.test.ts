import { describe, expect, test } from "bun:test";
import { assertNever, Bug } from "./bug";
import type { Outcome, UnknownCause } from "./outcome";
import * as outcome from "./outcome";
import { CAUSE_TEXT, failure, success, unknown } from "./outcome";

describe("outcome", () => {
  test("each maker gives its kind", () => {
    const ok = success(1);
    const refused = failure("refused", "m");
    const notKnown = unknown("timeout", "m");

    expect(ok.kind).toBe("success");
    if (ok.kind === "success") {
      expect(ok.value).toBe(1);
    }

    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("refused");
      expect(refused.message).toBe("m");
    }

    expect(notKnown.kind).toBe("unknown");
    if (notKnown.kind === "unknown") {
      expect(notKnown.cause).toBe("timeout");
      expect(notKnown.message).toBe("m");
    }
  });

  test("the external text is kept or absent", () => {
    const withText = failure("refused", "m", "x");
    expect(withText.kind).toBe("failure");
    if (withText.kind === "failure") {
      expect(withText.externalText).toBe("x");
    }
    expect("externalText" in unknown("timeout", "m")).toBe(false);
  });

  test("each cause has a text", () => {
    const causes: UnknownCause[] = [
      "timeout",
      "interrupted",
      "connection_lost",
      "no_engine_program",
      "no_engine_service",
      "bad_answer",
      "error_text_not_known",
      "no_answer",
    ];

    expect(Object.keys(CAUSE_TEXT)).toEqual(causes);
    expect(CAUSE_TEXT.bad_answer).toBe("Answer not readable");
  });

  test("a switch on kind with assertNever handles three kinds", () => {
    const describeResult = (result: Outcome<number>): string => {
      switch (result.kind) {
        case "success":
          return `success:${result.value}`;
        case "failure":
          return `failure:${result.reason}`;
        case "unknown":
          return `unknown:${result.cause}`;
        default:
          return assertNever(result);
      }
    };

    expect(describeResult(success(1))).toBe("success:1");
    expect(describeResult(failure("refused", "m"))).toBe("failure:refused");
    expect(describeResult(unknown("timeout", "m"))).toBe("unknown:timeout");
  });

  test("assertNever throws a Bug", () => {
    expect(() => assertNever("unexpected" as never)).toThrow(Bug);
  });

  test("the module exports only the makers", () => {
    expect(Object.keys(outcome).sort()).toEqual(
      ["success", "failure", "unknown", "found", "ABSENT", "CAUSE_TEXT"].sort(),
    );
  });
});
