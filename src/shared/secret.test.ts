import { describe, expect, test } from "bun:test";
import { parseSecret } from "./secret";

describe("secret", () => {
  test("an empty or absent text is not a secret", () => {
    for (const input of ["", undefined, null]) {
      const result = parseSecret(input);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("empty");
      }
    }
  });

  test("a secret does not show its text", () => {
    const text = "the-secret-text";
    const result = parseSecret(text);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      return;
    }
    const secret = result.value;

    const concatenated = `prefix ${secret}`;
    const template = `${secret}`;
    const json = JSON.stringify({ s: secret });

    expect(concatenated).toContain("[secret]");
    expect(concatenated).not.toContain(text);
    expect(template).toContain("[secret]");
    expect(template).not.toContain(text);
    expect(json).toContain("[secret]");
    expect(json).not.toContain(text);
  });

  test("equals compares the text", () => {
    const make = (text: string) => {
      const result = parseSecret(text);
      if (result.kind !== "success") {
        throw new Error("expected success");
      }
      return result.value;
    };

    const a = make("same-text");
    const b = make("same-text");
    const c = make("other-text");
    const d = make("same-text-longer");

    expect(a.equals(b)).toBe(true);
    expect(a.equals(c)).toBe(false);
    expect(a.equals(d)).toBe(false);
  });
});
