import type { Clock } from "../../shared/clock";
import type { ErrorBody } from "../../shared/errors/error-message";

export type Problem = { key: string; error: ErrorBody; since: number };

export interface Problems {
  raise(key: string, error: ErrorBody): void;
  end(key: string): void;
  present(): readonly Problem[];
  onChange(
    listener: (event: { kind: "raised" | "changed" | "ended"; problem: Problem }) => void,
  ): () => void;
}

type ProblemEvent = { kind: "raised" | "changed" | "ended"; problem: Problem };

export function createProblems(clock: Clock): Problems {
  const current = new Map<string, Problem>();
  const listeners = new Set<(event: ProblemEvent) => void>();

  function notify(kind: ProblemEvent["kind"], problem: Problem): void {
    for (const listener of [...listeners]) {
      listener({ kind, problem });
    }
  }

  return {
    raise(key: string, error: ErrorBody): void {
      const existing = current.get(key);
      if (existing !== undefined) {
        if (existing.error.code === error.code && existing.error.cause === error.cause) {
          return;
        }
        const changed: Problem = { key, error, since: existing.since };
        current.set(key, changed);
        notify("changed", changed);
        return;
      }
      const problem: Problem = { key, error, since: clock.now() };
      current.set(key, problem);
      notify("raised", problem);
    },

    end(key: string): void {
      const existing = current.get(key);
      if (existing === undefined) {
        return;
      }
      current.delete(key);
      notify("ended", existing);
    },

    present(): readonly Problem[] {
      return [...current.values()];
    },

    onChange(listener: (event: ProblemEvent) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
