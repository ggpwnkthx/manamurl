import { assertNever } from "./bug";
import type { Clock } from "./clock";
import { CAUSE_TEXT, type Outcome } from "./outcome";

export type Observed<T> =
  | { readonly known: true; readonly value: T; readonly readAt: number }
  | {
      readonly known: false;
      readonly last?: { readonly value: T; readonly readAt: number };
      readonly cause: string;
    };

export const NOT_READ: Observed<never> = {
  known: false,
  cause: "not read since the start of the controller",
};

function lastOf<T>(
  previous: Observed<T>,
): { readonly value: T; readonly readAt: number } | undefined {
  if (previous.known) {
    return { value: previous.value, readAt: previous.readAt };
  }
  return previous.last;
}

function notKnown<T>(previous: Observed<T>, cause: string): Observed<T> {
  const last = lastOf(previous);
  if (last === undefined) {
    return { known: false, cause };
  }
  return { known: false, last, cause };
}

export function observe<T>(previous: Observed<T>, outcome: Outcome<T>, clock: Clock): Observed<T> {
  switch (outcome.kind) {
    case "success":
      return { known: true, value: outcome.value, readAt: clock.now() };
    case "failure":
      return notKnown(previous, outcome.message);
    case "unknown":
      return notKnown(previous, CAUSE_TEXT[outcome.cause]);
    default:
      return assertNever(outcome);
  }
}
