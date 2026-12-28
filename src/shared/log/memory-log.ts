import type { Clock } from "../clock";
import { formatLogEntry, type LogInput } from "./log-entry";

export const SUPERVISOR_LOG_LIMIT_BYTES = 1048576; // DGN-11

export interface MemoryLog {
  log(input: LogInput): void;
  newest(): string;
}

export function createMemoryLog(clock: Clock, limit = SUPERVISOR_LOG_LIMIT_BYTES): MemoryLog {
  const lines: string[] = [];
  let totalBytes = 0;

  return {
    log(input: LogInput): void {
      const line = formatLogEntry({
        ...input,
        time: new Date(clock.now()).toISOString(),
        component: "supervisor",
      });
      const lineBytes = Buffer.byteLength(line);
      while (lines.length > 0 && totalBytes + lineBytes > limit) {
        const removed = lines.shift();
        if (removed !== undefined) {
          totalBytes -= Buffer.byteLength(removed);
        }
      }
      if (lineBytes > limit) {
        return;
      }
      lines.push(line);
      totalBytes += lineBytes;
    },

    newest(): string {
      return lines.join("");
    },
  };
}
