import { closeSync, fchmodSync, openSync, writeSync } from "node:fs";
import type { Clock } from "../../shared/clock";
import { formatLogEntry, type LogEntry, type LogInput } from "../../shared/log/log-entry";

export interface Logger {
  log(input: LogInput): void;
}

export function createLogger(options: {
  file: string;
  component: LogEntry["component"];
  clock: Clock;
}): Logger {
  return {
    log(input: LogInput): void {
      const entry: LogEntry = {
        ...input,
        time: new Date(options.clock.now()).toISOString(),
        component: options.component,
      };
      const descriptor = openSync(options.file, "a", 0o600);
      try {
        fchmodSync(descriptor, 0o600);
        writeSync(descriptor, formatLogEntry(entry));
      } finally {
        closeSync(descriptor);
      }
    },
  };
}
