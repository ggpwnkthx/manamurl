import { NEXT_STEP } from "../shared/api/errors";
import type { ErrorCode } from "../shared/errors/error-codes";
import type { CommandResult } from "./command";

export function commandFailure(code: ErrorCode, what: string, cause: string): CommandResult {
  return {
    kind: "failure",
    error: {
      what,
      cause,
      next: NEXT_STEP[code],
      code,
      outcome: "failure",
      request: "",
    },
  };
}
