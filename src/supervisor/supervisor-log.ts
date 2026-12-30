import type { Clock } from "../shared/clock";
import type { LinkHandlers } from "../shared/link/session";
import type { LogInput } from "../shared/log/log-entry";
import { createMemoryLog, SUPERVISOR_LOG_LIMIT_BYTES } from "../shared/log/memory-log";
import { success } from "../shared/outcome";

export function supervisorLog(clock: Clock): {
  log(input: LogInput): void;
  handlers: LinkHandlers;
} {
  const memory = createMemoryLog(clock, SUPERVISOR_LOG_LIMIT_BYTES);
  return {
    log(input: LogInput): void {
      memory.log(input);
    },
    handlers: {
      "supervisor.log": async () => success({ text: memory.newest() }),
    },
  };
}
