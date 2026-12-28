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
import {
  formatLogEntry,
  type LogEntry,
  type LogInput,
  type LogSubject,
} from "../../shared/log/log-entry";
import { LOG_FILE_LIMIT_BYTES, pruneLogs } from "./log-files";
import type { SecretRegistry } from "./redact";

export interface Logger {
  log(input: LogInput): void;
  setLevel(level: LogInput["level"]): void;
}

const LEVEL_ORDER: Record<LogInput["level"], number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

export function createLogger(options: {
  file: string;
  component: LogEntry["component"];
  clock: Clock;
  registry: SecretRegistry;
  onLogFailure: (message: string) => void;
}): Logger {
  const stateDirectory = dirname(options.file);
  pruneLogs(stateDirectory, options.clock);
  let size = existsSync(options.file) ? statSync(options.file).size : 0;
  let failureReported = false;
  let level = LEVEL_ORDER.info;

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

  function redactSubject(subject: LogSubject): LogSubject {
    const redacted: LogSubject = {
      kind: subject.kind,
      bytes: subject.bytes,
    };
    if (subject.id !== undefined) {
      redacted.id = options.registry.redact(subject.id);
    }
    return redacted;
  }

  return {
    log(input: LogInput): void {
      if (LEVEL_ORDER[input.level] > level) {
        return;
      }
      const entry: LogEntry = {
        ...input,
        event: options.registry.redact(input.event),
        message: options.registry.redact(input.message),
        time: new Date(options.clock.now()).toISOString(),
        component: options.component,
      };
      if (input.request !== undefined) {
        entry.request = options.registry.redact(input.request);
      }
      if (input.workspace !== undefined) {
        entry.workspace = options.registry.redact(input.workspace);
      }
      if (input.host !== undefined) {
        entry.host = options.registry.redact(input.host);
      }
      if (input.project !== undefined) {
        entry.project = options.registry.redact(input.project);
      }
      if (input.code !== undefined) {
        entry.code = options.registry.redact(input.code);
      }
      if (input.cause !== undefined) {
        entry.cause = options.registry.redact(input.cause);
      }
      if (input.about !== undefined) {
        entry.about = redactSubject(input.about);
      }
      const line = formatLogEntry(entry);
      try {
        append(line);
        failureReported = false;
      } catch (error) {
        if (!failureReported) {
          failureReported = true;
          const text = error instanceof Error ? error.message : String(error);
          options.onLogFailure(text);
        }
      }
    },

    setLevel(nextLevel: LogInput["level"]): void {
      level = LEVEL_ORDER[nextLevel];
    },
  };
}
