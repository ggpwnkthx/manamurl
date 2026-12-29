import { describe, expect, test } from "bun:test";
import { notKnown } from "./known";
import { moveQuestion, olderImageLine } from "./move-view";

describe("move view", () => {
  test("IMG-32: the client names the processes that a move ends", () => {
    const lines = moveQuestion({
      workspace: "shop",
      processes: {
        known: true,
        value: [{ name: "node server.js" }, { name: "bash", terminal: "t2" }],
        at: 5,
      },
    });
    expect(lines).toEqual([
      "A move of shop ends these processes:",
      "- node server.js",
      "- bash (terminal t2)",
      "Move shop to the current image?",
    ]);

    const unknownLines = moveQuestion({
      workspace: "shop",
      processes: notKnown("time limit"),
    });
    expect(unknownLines[0]).toBe("processes: not known: time limit");
  });

  test("IMG-33: the client offers the move", () => {
    expect(olderImageLine("shop")).toBe(
      'shop uses an older image. Run "manamurl restart shop" to move it.',
    );
  });
});
