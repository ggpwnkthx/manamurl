import type { ImageType } from "./image-type";
import { outsideText, stripControlCharacters } from "./outside-text";

export type PruneResult = {
  removed: { name: string; type: ImageType }[];
  failed: { name: string; type: ImageType; known: boolean; cause: string }[];
};

function causeLine(cause: string): string {
  const text = stripControlCharacters(outsideText(cause, "service"));
  return text.replace(/\r\n|\r|\n/g, " ");
}

export function pruneLines(hostName: string, result: PruneResult): string[] {
  const lines = [
    `${hostName}: ${result.removed.length} images removed, ${result.failed.length} not removed`,
  ];
  for (const image of result.removed) {
    lines.push(`removed ${image.type} ${image.name}`);
  }
  for (const image of result.failed) {
    const cause = causeLine(image.cause);
    const shown = image.known ? cause : `not known: ${cause}`;
    lines.push(`not removed ${image.type} ${image.name}: ${shown}`);
  }
  return lines;
}

export function pruneUnknownLine(hostName: string, cause: string): string {
  return `${hostName}: images not known: ${causeLine(cause)}. Nothing was removed.`;
}
