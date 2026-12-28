import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LogEntry } from "../../shared/log/log-entry";

function entryTime(entry: LogEntry): number {
  if (typeof entry.time !== "string") {
    return Number.NaN;
  }
  return Date.parse(entry.time);
}

export function readLogEntries(
  stateDirectory: string,
  selection: { workspace?: string; host?: string; request?: string },
): { entries: LogEntry[]; unreadable: number } {
  const entries: LogEntry[] = [];
  let unreadable = 0;
  const names = readdirSync(stateDirectory)
    .filter((name) => /^controller.*\.log$/.test(name))
    .sort();

  for (const name of names) {
    const text = readFileSync(join(stateDirectory, name), "utf8");
    for (const line of text.split("\n")) {
      if (line === "") {
        continue;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        unreadable += 1;
        continue;
      }
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        unreadable += 1;
        continue;
      }
      const entry = parsed as LogEntry;
      if (selection.workspace !== undefined && entry.workspace !== selection.workspace) {
        continue;
      }
      if (selection.host !== undefined && entry.host !== selection.host) {
        continue;
      }
      if (selection.request !== undefined && entry.request !== selection.request) {
        continue;
      }
      entries.push(entry);
    }
  }

  entries.sort((left, right) => {
    const leftTime = entryTime(left);
    const rightTime = entryTime(right);
    if (Number.isNaN(leftTime) || Number.isNaN(rightTime)) {
      return 0;
    }
    return leftTime - rightTime;
  });

  return { entries, unreadable };
}
