import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

export type RecordLine = {
  at: number;
  type: "prompt" | "output" | "turn-start" | "turn-end";
  n: number;
  text?: string;
  background?: number;
};

export function appendRecord(path: string, line: RecordLine): void {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, `${JSON.stringify(line)}\n`);
}

export function readRecord(path: string): RecordLine[] {
  if (!existsSync(path)) {
    return [];
  }
  const lines: RecordLine[] = [];
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    if (raw.trim() === "") {
      continue;
    }
    lines.push(JSON.parse(raw) as RecordLine);
  }
  return lines;
}
