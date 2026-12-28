export type Outcome<T, R extends string = string> =
  | { readonly kind: "success"; readonly value: T }
  | {
      readonly kind: "failure";
      readonly reason: R;
      readonly message: string;
      readonly externalText?: string;
    }
  | {
      readonly kind: "unknown";
      readonly cause: UnknownCause;
      readonly message: string;
      readonly externalText?: string;
    };

export type UnknownCause =
  | "timeout" // Time limit
  | "interrupted" // Cancelled command
  | "connection_lost" // No connection to the host
  | "no_engine_program" // No engine program
  | "no_engine_service" // No connection to the engine service
  | "bad_answer" // Answer not readable
  | "error_text_not_known" // Error text not known
  | "no_answer"; // a supervisor, a service or a process that is not an engine gave no answer

export type Found<T> = { readonly found: true; readonly item: T } | { readonly found: false };

export function success<T>(value: T): Outcome<T, never> {
  return { kind: "success", value };
}

export function failure<R extends string>(
  reason: R,
  message: string,
  externalText?: string,
): Outcome<never, R> {
  if (externalText === undefined) {
    return { kind: "failure", reason, message };
  }
  return { kind: "failure", reason, message, externalText };
}

export function unknown(
  cause: UnknownCause,
  message: string,
  externalText?: string,
): Outcome<never, never> {
  if (externalText === undefined) {
    return { kind: "unknown", cause, message };
  }
  return { kind: "unknown", cause, message, externalText };
}

export function found<T>(item: T): Found<T> {
  return { found: true, item };
}

export const ABSENT: Found<never> = { found: false };

export const CAUSE_TEXT: Record<UnknownCause, string> = {
  timeout: "Time limit",
  interrupted: "Cancelled command",
  connection_lost: "No connection to the host",
  no_engine_program: "No engine program",
  no_engine_service: "No connection to the engine service",
  bad_answer: "Answer not readable",
  error_text_not_known: "Error text not known",
  no_answer: "No answer",
};
