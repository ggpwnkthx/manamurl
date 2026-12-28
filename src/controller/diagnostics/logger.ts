import {
  closeSync,
  existsSync,
  fchmodSync,
  openSync,
  renameSync,
  statSync,
  writeSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { Clock } from "../../shared/clock";
import { formatLogEntry, type LogEntry, type LogInput } from "../../shared/log/log-entry";
import { LOG_FILE_LIMIT_BYTES, pruneLogs } from "./log-files";

export interface Logger {
  log(input: LogInput): void;
}

export function createLogger(options: {
  file: string;
  component: LogEntry["component"];
  clock: Clock;
}): Logger {
  const stateDirectory = dirname(options.file);
  pruneLogs(stateDirectory, options.clock);
  let size = existsSync(options.file) ? statSync(options.file).size : 0;

  function nextRotationPath(): string {
    let milliseconds = options.clock.now();
    let path = join(stateDirectory, `controller-${milliseconds}.log`);
    while (existsSync(path)) {
      milliseconds += 1;
      path = join(stateDirectory, `controller-${milliseconds}.log`);
    }
    return path;
  }

  function append(line: string): void {
    const lineBytes = Buffer.byteLength(line);
    if (size > 0 && size + lineBytes > LOG_FILE_LIMIT_BYTES) {
      renameSync(options.file, nextRotationPath());
      size = 0;
      pruneLogs(stateDirectory, options.clock);
    }
    const descriptor = openSync(options.file, "a", 0o600);
    try {
      fchmodSync(descriptor, 0o600);
      writeSync(descriptor, line);
    } finally {
      closeSync(descriptor);
    }
    size += lineBytes;
  }

  return {
    log(input: LogInput): void {
      const entry: LogEntry = {
        ...input,
        time: new Date(options.clock.now()).toISOString(),
        component: options.component,
      };
      append(formatLogEntry(entry));
    },
  };
}
