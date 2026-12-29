import { createHash } from "node:crypto";
import type { ImageDefinition } from "./build";

function hash256(contents: Uint8Array | string): string {
  return createHash("sha256").update(contents).digest("hex");
}

function byCodeUnits(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function sortedPairs(record: Readonly<Record<string, string>>): [string, string][] {
  return Object.entries(record).sort(([a], [b]) => byCodeUnits(a, b));
}

export function imageName(definition: ImageDefinition): string {
  const { type, files, args, labels, network, ...rest } = definition;
  const complete: Record<string, never> = rest;
  void complete;

  const filesList = [...files]
    .sort((a, b) => byCodeUnits(a.path, b.path))
    .map((file) => [file.path, file.mode, hash256(file.contents)]);
  const text = JSON.stringify([
    type,
    network ?? null,
    sortedPairs(args),
    sortedPairs(labels),
    filesList,
  ]);
  const hash = hash256(text).slice(0, 32);
  return `localhost/manamurl/${type}:${hash}`;
}

export function isManamurlImageName(text: string): boolean {
  return /^localhost\/manamurl\/(base|harness|workspace|helper|engine):[0-9a-f]{32}$/.test(text);
}
