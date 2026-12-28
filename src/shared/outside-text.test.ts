import { describe, expect, test } from "bun:test";
import { outsideText, stripControlCharacters } from "./outside-text";

describe("outside text", () => {
  test("outside text keeps its source", () => {
    const text = outsideText("x", "agent");
    expect(text.raw).toBe("x");
    expect(text.source).toBe("agent");
  });

  test("stripControlCharacters removes escape sequences", () => {
    const text = outsideText("a\u001Bb\u0007c\u007Fd\ne\tf", "service");
    expect(stripControlCharacters(text)).toBe("abcd\ne\tf");
  });
});
