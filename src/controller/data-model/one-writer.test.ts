import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const projectRoot = join(import.meta.dir, "../../..");
const sourceRoot = join(projectRoot, "src");

const restrictedDirectories = ["src/supervisor/", "src/window/", "src/agentcmd/", "src/container/"];

function importTexts(text: string): string[] {
  const imports: string[] = [];
  const pattern = /(?:from\s*"|import\(\s*")([^"]+)"/g;
  for (const match of text.matchAll(pattern)) {
    const value = match[1];
    if (value !== undefined) {
      imports.push(value);
    }
  }
  return imports;
}

function refusedImports(path: string, text: string): string[] {
  const refused: string[] = [];
  const inRestrictedDirectory = restrictedDirectories.some((prefix) => path.startsWith(prefix));
  for (const importPath of importTexts(text)) {
    // Q-121: the operation record of the supervisor (LNK-18) is a database of its own in the
    // workspace. It has no record of tables 2 to 6, so DAT-8 permits this one file.
    if (
      importPath === "bun:sqlite" &&
      !path.startsWith("src/controller/store/") &&
      path !== "src/supervisor/operation-record.ts"
    ) {
      refused.push(`${path}: ${importPath}`);
    }
    if (
      inRestrictedDirectory &&
      (importPath.includes("controller/store") || importPath.includes("controller/data-model"))
    ) {
      refused.push(`${path}: ${importPath}`);
    }
  }
  return refused;
}

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "testing" && directory === sourceRoot) {
        continue;
      }
      files.push(...sourceFiles(fullPath));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      files.push(fullPath);
    }
  }
  return files;
}

function refusedImportsOfTree(): string[] {
  const refused: string[] = [];
  for (const fullPath of sourceFiles(sourceRoot)) {
    const path = relative(projectRoot, fullPath).split(sep).join("/");
    const text = readFileSync(fullPath, "utf8");
    refused.push(...refusedImports(path, text));
  }
  return refused;
}

test("DAT-8: only the controller store opens the database", () => {
  expect(refusedImportsOfTree()).toEqual([]);
  expect(refusedImports("src/server/a.ts", 'import { Database } from "bun:sqlite"')).toHaveLength(
    1,
  );
  expect(
    refusedImports("src/supervisor/terminals.ts", 'import { Database } from "bun:sqlite"'),
  ).toHaveLength(1);
  expect(
    refusedImports("src/supervisor/operation-record.ts", 'import { Database } from "bun:sqlite"'),
  ).toEqual([]);
  expect(
    refusedImports(
      "src/supervisor/operation-record.ts",
      'import { openStore } from "../controller/store/store"',
    ),
  ).toHaveLength(1);
});
