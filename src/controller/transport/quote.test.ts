import { describe, expect, test } from "bun:test";
import { quoteCommand } from "./quote";

const words = ["", "two words", "it's", "$(id)", "a;b", "*", "\\", "line\nbreak"];

describe("quote", () => {
  test("TRN-7: a shell receives each word unchanged", () => {
    const result = Bun.spawnSync({
      cmd: ["sh", "-c", quoteCommand(["printf", "%s\\0", ...words])],
      stdout: "pipe",
      stderr: "pipe",
    });

    expect(result.exitCode).toBe(0);
    expect(new TextDecoder().decode(result.stdout).split("\0").slice(0, -1)).toEqual(words);
  });
});
