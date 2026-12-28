import { expect, test } from "bun:test";
import { makeError } from "../../shared/errors/error-message";
import { TestClock } from "../../testing/test-clock";
import { createProblems, type Problem } from "./problems";

type Event = { kind: "raised" | "changed" | "ended"; problem: Problem };

function errorWithCause(cause: string, request = "7f3a9c") {
  return makeError({
    code: "host-no-answer",
    outcome: "failure",
    what: "The host did not answer.",
    cause: { known: true, text: cause },
    next: "Check the host.",
    request,
  });
}

test("DGN-21: ten equal raises give one message, a return gives two", () => {
  const clock = new TestClock(1000);
  const problems = createProblems(clock);
  const events: Event[] = [];
  problems.onChange((event) => events.push(event));
  const error = errorWithCause("The host gave no answer.");
  for (let count = 0; count < 10; count++) {
    problems.raise("host:one", error);
  }
  expect(events).toHaveLength(1);
  expect(events[0]?.kind).toBe("raised");
  problems.end("host:one");
  problems.raise("host:one", error);
  expect(events.map((event) => event.kind)).toEqual(["raised", "ended", "raised"]);
});

test("DGN-21: a changed cause gives one more message", () => {
  const clock = new TestClock(1000);
  const problems = createProblems(clock);
  const events: Event[] = [];
  problems.onChange((event) => events.push(event));
  problems.raise("host:one", errorWithCause("The host gave no answer."));
  clock.advance(500);
  problems.raise("host:one", errorWithCause("The host refused the command."));
  expect(events).toHaveLength(2);
  expect(events[1]?.kind).toBe("changed");
  expect(events[1]?.problem.since).toBe(1000);
  expect(problems.present()[0]?.since).toBe(1000);
  expect(problems.present()[0]?.error.cause).toBe("The host refused the command.");
});

test("DGN-22: an ended problem is not present", () => {
  const clock = new TestClock(1000);
  const problems = createProblems(clock);
  const events: Event[] = [];
  problems.onChange((event) => events.push(event));
  problems.raise("host:one", errorWithCause("The host gave no answer."));
  problems.end("host:one");
  expect(problems.present()).toEqual([]);
  const last = events[events.length - 1];
  expect(last?.kind).toBe("ended");
  expect(last?.problem.key).toBe("host:one");
});
