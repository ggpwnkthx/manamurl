import { outsideText, stripControlCharacters } from "./outside-text";

export type HostObjectEnd = {
  object: string;
  kind: "image" | "volume";
  result: "removed" | "stays";
  cause?: string;
};

export function hostRemovalLines(hostName: string, ends: readonly HostObjectEnd[]): string[] {
  const lines = ends
    .filter((end) => end.result === "stays")
    .map((end) => {
      const cause = stripControlCharacters(outsideText(end.cause ?? "", "service"))
        .replace(/\s+/g, " ")
        .trim();
      return `stays on ${hostName}: ${end.kind} ${end.object}: ${cause}`;
    });
  if (lines.length === 0) {
    return [`${hostName} has no object of this controller`];
  }
  return lines;
}
