import { existsSync, readdirSync, readFileSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import type { Clock } from "../../shared/clock";

export const LOG_FILE_LIMIT_BYTES = 5 * 1048576; // DGN-45
export const LOG_TOTAL_LIMIT_BYTES = 50 * 1048576; // DGN-8
export const LOG_AGE_LIMIT_MS = 14 * 86400000; // DGN-9

interface LogFileInfo {
  readonly name: string;
  readonly path: string;
  readonly size: number;
  readonly newestTime: number;
}

function readNewestTime(path: string, modificationTime: number): number {
  try {
    const content = readFileSync(path, "utf8");
    const lines = content.split("\n");
    let lastLine = "";
    for (let index = lines.length - 1; index >= 0; index--) {
      const line = lines[index];
      if (line !== undefined && line.trim().length > 0) {
        lastLine = line;
        break;
      }
    }
    if (lastLine.length === 0) {
      return modificationTime;
    }
    const parsed: unknown = JSON.parse(lastLine);
    if (typeof parsed !== "object" || parsed === null) {
      return modificationTime;
    }
    const time = (parsed as { time?: unknown }).time;
    if (typeof time !== "string") {
      return modificationTime;
    }
    const parsedTime = Date.parse(time);
    if (Number.isNaN(parsedTime)) {
      return modificationTime;
    }
    return parsedTime;
  } catch {
    return modificationTime;
  }
}

export function pruneLogs(stateDirectory: string, clock: Clock): void {
  if (!existsSync(stateDirectory)) {
    return;
  }
  const files: LogFileInfo[] = [];
  for (const entry of readdirSync(stateDirectory, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".log")) {
      continue;
    }
    const path = join(stateDirectory, entry.name);
    const stats = statSync(path);
    files.push({
      name: entry.name,
      path,
      size: stats.size,
      newestTime: readNewestTime(path, stats.mtimeMs),
    });
  }

  const now = clock.now();
  const remaining: LogFileInfo[] = [];
  for (const file of files) {
    if (file.name !== "controller.log" && now - file.newestTime > LOG_AGE_LIMIT_MS) {
      unlinkSync(file.path);
    } else {
      remaining.push(file);
    }
  }

  let total = 0;
  for (const file of remaining) {
    total += file.size;
  }
  const removable = remaining.filter((file) => file.name !== "controller.log");
  removable.sort(
    (left, right) => left.newestTime - right.newestTime || left.name.localeCompare(right.name),
  );
  for (const file of removable) {
    if (total <= LOG_TOTAL_LIMIT_BYTES) {
      break;
    }
    unlinkSync(file.path);
    total -= file.size;
  }
}
