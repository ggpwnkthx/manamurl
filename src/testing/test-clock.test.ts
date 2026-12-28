import { expect, test } from "bun:test";
import { SequenceIdSource, TestClock } from "./test-clock";

test("advance runs due timers in sequence", () => {
  const clock = new TestClock(1000);
  const order: number[] = [];
  clock.after(30, () => {
    order.push(30);
  });
  clock.after(10, () => {
    order.push(10);
  });
  clock.after(20, () => {
    order.push(20);
  });

  clock.advance(30);

  expect(order).toEqual([10, 20, 30]);
  expect(clock.now()).toBe(1030);
});

test("a cancelled timer does not run", () => {
  const clock = new TestClock(0);
  let ran = false;
  const cancel = clock.after(10, () => {
    ran = true;
  });

  cancel();
  clock.advance(20);

  expect(ran).toBe(false);
});

test("the sequence source repeats for a new instance", () => {
  const first = new SequenceIdSource();
  const second = new SequenceIdSource();

  const firstIds = [first.randomId(6), first.randomId(6), first.randomId(6)];
  const secondIds = [second.randomId(6), second.randomId(6), second.randomId(6)];

  expect(firstIds).toEqual(["aaaaaa", "aaaaab", "aaaaac"]);
  expect(secondIds).toEqual(firstIds);
});
