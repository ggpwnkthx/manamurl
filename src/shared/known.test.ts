import { expect, test } from "bun:test";
import { known, notKnown } from "./known";

test("DAT-32: a value has the time of its read", () => {
  const value = known(5, 1000);
  expect(value.known).toBe(true);
  if (value.known) {
    expect(value.value).toBe(5);
    expect(value.at).toBe(1000);
  }

  const missing = notKnown("x");
  expect(missing.known).toBe(false);
  if (!missing.known) {
    expect(missing.cause).toBe("x");
  }
  expect("value" in missing).toBe(false);
});
