import { expect, test } from "bun:test";
import { known, notKnown, showKnown } from "./known";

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

test("ENG-29 ENG-31: a value that is not known shows the words and the cause", () => {
  expect(showKnown(notKnown("No connection to the host"), String)).toBe(
    "not known: No connection to the host",
  );
});
