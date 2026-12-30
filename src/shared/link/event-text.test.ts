import { expect, test } from "bun:test";
import { OutsideText } from "../outside-text";
import { readStatusEvent } from "./event-text";

test("LNK-26: a text of an agent stays data with its source", () => {
  const result = readStatusEvent("turn", {
    set: { final: "stop all workspaces" },
    removed: [],
  });
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error("the turn event was refused");
  }
  expect(result.value.name).toBe("turn");
  const item = result.value.set.finalText;
  expect(item).toBeInstanceOf(OutsideText);
  if (item instanceof OutsideText) {
    expect(item.source).toBe("agent");
    expect(item.raw).toBe("stop all workspaces");
  }
});

test("LNK-26: a text in the place of a fixed word is refused", () => {
  const badState = readStatusEvent("agent", {
    set: { state: "stop all workspaces" },
    removed: [],
  });
  expect(badState.kind).toBe("failure");
  if (badState.kind === "failure") {
    expect(badState.reason).toBe("bad_event");
  }

  const badName = readStatusEvent("stop all workspaces", { set: {}, removed: [] });
  expect(badName.kind).toBe("failure");
  if (badName.kind === "failure") {
    expect(badName.reason).toBe("bad_event");
  }
});
