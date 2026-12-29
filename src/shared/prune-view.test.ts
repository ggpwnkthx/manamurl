import { describe, expect, test } from "bun:test";
import type { PruneResult } from "./prune-view";
import { pruneLines, pruneUnknownLine } from "./prune-view";

describe("prune view", () => {
  test("IMG-38: each removed image and each failure is shown", () => {
    const result: PruneResult = {
      removed: [
        { name: "localhost/manamurl/base:2", type: "base" },
        { name: "localhost/manamurl/workspace:1", type: "workspace" },
      ],
      failed: [
        {
          name: "localhost/manamurl/harness:1",
          type: "harness",
          known: true,
          cause: "image is in use",
        },
        { name: "localhost/manamurl/base:1", type: "base", known: false, cause: "time limit" },
      ],
    };

    const lines = pruneLines("This machine", result);

    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("This machine: 2 images removed, 2 not removed");
    expect(lines[lines.length - 1]).toBe(
      "not removed base localhost/manamurl/base:1: not known: time limit",
    );

    const multiline: PruneResult = {
      removed: [],
      failed: [
        {
          name: "localhost/manamurl/base:1",
          type: "base",
          known: true,
          cause: "first line\nsecond line\r\nthird line",
        },
      ],
    };
    const multilineLines = pruneLines("h", multiline);
    expect(multilineLines).toHaveLength(2);
    expect(multilineLines[1]).toBe(
      "not removed base localhost/manamurl/base:1: first line second line third line",
    );
  });

  test("IMG-38: a host without an answer shows no number", () => {
    expect(pruneUnknownLine("h", "time limit")).toBe(
      "h: images not known: time limit. Nothing was removed.",
    );
  });

  test("IMG-38: no old image gives one line", () => {
    expect(pruneLines("h", { removed: [], failed: [] })).toEqual([
      "h: 0 images removed, 0 not removed",
    ]);
  });
});
