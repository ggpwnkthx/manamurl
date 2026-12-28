import { expect, test } from "bun:test";
import { TestClock } from "../testing/test-clock";
import { NOT_READ, observe } from "./observed";
import { success, unknown } from "./outcome";

test("DAT-18: a failed read keeps the earlier value with its time and a mark", () => {
  const clock = new TestClock(1000);
  const first = observe(NOT_READ, success(5), clock);
  clock.advance(1000);
  const failed = observe(first, unknown("timeout", "m"), clock);
  expect(failed).toEqual({
    known: false,
    last: { value: 5, readAt: 1000 },
    cause: "Time limit",
  });
});

test("DAT-32: a read value has the time of its read", () => {
  const clock = new TestClock(1000);
  expect(observe(NOT_READ, success(5), clock)).toEqual({
    known: true,
    value: 5,
    readAt: 1000,
  });
});

test("DAT-33: a value that was not read is not known", () => {
  expect(NOT_READ.known).toBe(false);
  expect("last" in NOT_READ).toBe(false);
});
