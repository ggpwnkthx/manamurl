export type Known<T> = { known: true; value: T; at: number } | { known: false; cause: string };

export function known<T>(value: T, at: number): Known<T> {
  return { known: true, value, at };
}

export function notKnown(cause: string): Known<never> {
  return { known: false, cause };
}

export function showKnown<T>(value: Known<T>, format: (value: T) => string): string {
  if (value.known) {
    return format(value.value);
  }
  return `not known: ${value.cause}`;
}
