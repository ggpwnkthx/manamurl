import { closeSync, fchmodSync, openSync, writeSync } from "node:fs";
import type { Clock } from "../../shared/clock";
import { formatLogEntry, type LogEntry, type LogInput } from "../../shared/log/log-entry";

export interface Logger {
  log(input: LogInput): void;
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

function isoTime(epochMs: number): string {
  const totalSeconds = Math.floor(epochMs / 1000);
  const milliseconds = epochMs - totalSeconds * 1000;
  let secondOfDay = totalSeconds % 86400;
  if (secondOfDay < 0) {
    secondOfDay += 86400;
  }
  const days = (totalSeconds - secondOfDay) / 86400;

  const shifted = days + 719468;
  const era = Math.floor(shifted / 146097);
  const dayOfEra = shifted - era * 146097;
  const yearOfEra = Math.floor(
    (dayOfEra -
      Math.floor(dayOfEra / 1460) +
      Math.floor(dayOfEra / 36524) -
      Math.floor(dayOfEra / 146096)) /
      365,
  );
  const yearBase = yearOfEra + era * 400;
  const dayOfYear =
    dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthPart = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthPart + 2) / 5) + 1;
  const month = monthPart + (monthPart < 10 ? 3 : -9);
  const year = yearBase + (month <= 2 ? 1 : 0);

  const hour = Math.floor(secondOfDay / 3600);
  secondOfDay -= hour * 3600;
  const minute = Math.floor(secondOfDay / 60);
  const second = secondOfDay - minute * 60;

  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}T${pad(hour, 2)}:${pad(minute, 2)}:${pad(second, 2)}.${pad(milliseconds, 3)}Z`;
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
        time: isoTime(options.clock.now()),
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
