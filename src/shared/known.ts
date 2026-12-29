export type Known<T> = { known: true; value: T; at: number } | { known: false; cause: string };

export function known<T>(value: T, at: number): Known<T> {
  return { known: true, value, at };
}

export function notKnown(cause: string): Known<never> {
  return { known: false, cause };
}
