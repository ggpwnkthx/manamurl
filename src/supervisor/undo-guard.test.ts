import { expect, test } from "bun:test";
import { failure, success, unknown } from "../shared/outcome";
import { withUndoPoint } from "./undo-guard";

test("LNK-29: no undo point and no confirmation means no change", async () => {
  const outcomes = [
    async () => failure("refused", "no checkpoint"),
    async () => unknown("timeout", "no answer"),
  ];
  for (const makeUndoPoint of outcomes) {
    let changes = 0;
    const result = await withUndoPoint(false, makeUndoPoint, async () => {
      changes += 1;
      return success("changed");
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("no_undo_point");
    }
    expect(changes).toBe(0);
  }
});

test("LNK-29: a change follows an undo point or a confirmation", async () => {
  let changes = 0;
  const withPoint = await withUndoPoint(
    false,
    async () => success("u1"),
    async () => {
      changes += 1;
      return success("changed");
    },
  );
  expect(withPoint).toEqual(success({ undoPoint: "u1", result: "changed" }));
  expect(changes).toBe(1);

  changes = 0;
  const confirmed = await withUndoPoint(
    true,
    async () => failure("refused", "no checkpoint"),
    async () => {
      changes += 1;
      return success("changed");
    },
  );
  expect(changes).toBe(1);
  expect(confirmed.kind).toBe("success");
  if (confirmed.kind === "success") {
    expect(confirmed.value.undoPoint).toBeNull();
    expect(confirmed.value.result).toBe("changed");
  }
});
