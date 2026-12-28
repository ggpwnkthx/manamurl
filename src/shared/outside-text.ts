export type OutsideSource = "agent" | "repository" | "skill" | "web_page" | "service";

let createOutsideText: (raw: string, source: OutsideSource) => OutsideText;

export class OutsideText {
  readonly raw: string;
  readonly source: OutsideSource;

  private constructor(raw: string, source: OutsideSource) {
    this.raw = raw;
    this.source = source;
  }

  static {
    createOutsideText = (raw: string, source: OutsideSource): OutsideText =>
      new OutsideText(raw, source);
  }
}

export function outsideText(raw: string, source: OutsideSource): OutsideText {
  return createOutsideText(raw, source);
}

export function stripControlCharacters(text: OutsideText): string {
  let result = "";
  for (const character of text.raw) {
    const code = character.charCodeAt(0);
    const isControl = code < 0x20 && code !== 0x0a && code !== 0x09;
    if (!isControl && code !== 0x7f) {
      result += character;
    }
  }
  return result;
}
