import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

function filesBelow(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...filesBelow(path));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files.sort();
}

test("TST-30: a definition has no version that can change", () => {
  const images = resolve(import.meta.dir, "../../../images");
  const files = filesBelow(images);
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    expect(text).not.toMatch(/\blatest\b/);
    for (const line of text.split("\n")) {
      if (line.trimStart().startsWith("ARG")) {
        expect(line).not.toContain("=");
      }
    }
  }
});
