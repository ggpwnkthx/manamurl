import { describe, expect, test } from "bun:test";
import { engineWaitAnswer } from "./functions";

const BAD_ANSWER_TEXT = "the answer of engine.wait is not correct";

describe("the link functions", () => {
  test("LNK-14: an answer without details is true or false", () => {
    expect(engineWaitAnswer(false, true)).toEqual({ kind: "success", value: { ready: true } });
    expect(engineWaitAnswer(false, false)).toEqual({ kind: "success", value: { ready: false } });

    for (const value of [{ ready: true }, null, "true"]) {
      const result = engineWaitAnswer(false, value);
      expect(result.kind).toBe("unknown");
      if (result.kind === "unknown") {
        expect(result.cause).toBe("bad_answer");
        expect(result.message).toBe(BAD_ANSWER_TEXT);
      }
    }

    expect(engineWaitAnswer(true, { ready: false, cause: "x" })).toEqual({
      kind: "success",
      value: { ready: false, cause: "x" },
    });
    const wrong = engineWaitAnswer(true, true);
    expect(wrong.kind).toBe("unknown");
    if (wrong.kind === "unknown") {
      expect(wrong.cause).toBe("bad_answer");
      expect(wrong.message).toBe(BAD_ANSWER_TEXT);
    }
  });
});
