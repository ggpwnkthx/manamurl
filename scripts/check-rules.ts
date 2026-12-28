import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

export type Finding = {
  path: string;
  line: number;
  rule: string;
  message: string;
};

const SCANNED_ROOTS = ["src/", "tests/", "scripts/"];
const EXCLUDED_PATHS = new Set(["scripts/check-rules.ts", "scripts/check-rules.test.ts"]);
const FIXTURES_PREFIX = "src/testing/fixtures/";
const root = resolve(import.meta.dir, "..");

function normalizePath(path: string): string {
  return path.replaceAll("\\", "/").replace(/^\.\//, "");
}

function isExcluded(path: string): boolean {
  return EXCLUDED_PATHS.has(path) || path.startsWith(FIXTURES_PREFIX);
}

function isScanned(path: string): boolean {
  return SCANNED_ROOTS.some((scannedRoot) => path.startsWith(scannedRoot));
}

function isTestFile(path: string): boolean {
  return path.endsWith(".test.ts") || path.endsWith(".test.tsx");
}

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === "\n") {
      line++;
    }
  }
  return line;
}

function isIdentifierStart(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z_$]/.test(char);
}

function isIdentifierPart(char: string | undefined): boolean {
  return char !== undefined && /[A-Za-z0-9_$]/.test(char);
}

function skipLineComment(text: string, start: number): number {
  let i = start + 2;
  while (i < text.length && text[i] !== "\n") {
    i++;
  }
  return i;
}

function skipBlockComment(text: string, start: number): number {
  let i = start + 2;
  while (i < text.length) {
    if (text[i] === "*" && text[i + 1] === "/") {
      return i + 2;
    }
    i++;
  }
  return i;
}

function skipString(text: string, start: number): number {
  const quote = text[start];
  let i = start + 1;
  while (i < text.length) {
    const char = text[i];
    if (char === "\\") {
      i += 2;
      continue;
    }
    if (char === quote) {
      return i + 1;
    }
    if (char === "\n") {
      return i;
    }
    i++;
  }
  return i;
}

function skipBraced(text: string, start: number): number {
  let depth = 1;
  let i = start + 1;
  while (i < text.length) {
    const char = text[i];
    if (char === "/" && text[i + 1] === "/") {
      i = skipLineComment(text, i);
      continue;
    }
    if (char === "/" && text[i + 1] === "*") {
      i = skipBlockComment(text, i);
      continue;
    }
    if (char === '"' || char === "'") {
      i = skipString(text, i);
      continue;
    }
    if (char === "`") {
      i = skipTemplate(text, i);
      continue;
    }
    if (char === "{") {
      depth++;
      i++;
      continue;
    }
    if (char === "}") {
      depth--;
      i++;
      if (depth === 0) {
        return i;
      }
      continue;
    }
    i++;
  }
  return i;
}

function skipTemplate(text: string, start: number): number {
  let i = start + 1;
  while (i < text.length) {
    const char = text[i];
    if (char === "\\") {
      i += 2;
      continue;
    }
    if (char === "`") {
      return i + 1;
    }
    if (char === "$" && text[i + 1] === "{") {
      i = skipBraced(text, i + 1);
      continue;
    }
    i++;
  }
  return i;
}

function skipParens(text: string, start: number): number {
  let depth = 1;
  let i = start + 1;
  while (i < text.length) {
    const char = text[i];
    if (char === "/" && text[i + 1] === "/") {
      i = skipLineComment(text, i);
      continue;
    }
    if (char === "/" && text[i + 1] === "*") {
      i = skipBlockComment(text, i);
      continue;
    }
    if (char === '"' || char === "'") {
      i = skipString(text, i);
      continue;
    }
    if (char === "`") {
      i = skipTemplate(text, i);
      continue;
    }
    if (char === "(") {
      depth++;
      i++;
      continue;
    }
    if (char === ")") {
      depth--;
      i++;
      if (depth === 0) {
        return i;
      }
      continue;
    }
    i++;
  }
  return i;
}

function skipWhitespaceAndComments(text: string, start: number): number {
  let i = start;
  while (i < text.length) {
    const char = text[i];
    if (char !== undefined && /\s/.test(char)) {
      i++;
      continue;
    }
    if (char === "/" && text[i + 1] === "/") {
      i = skipLineComment(text, i);
      continue;
    }
    if (char === "/" && text[i + 1] === "*") {
      i = skipBlockComment(text, i);
      continue;
    }
    break;
  }
  return i;
}

function isEmptyBlock(body: string): boolean {
  let i = 0;
  while (i < body.length) {
    const char = body[i];
    if (char !== undefined && /\s/.test(char)) {
      i++;
      continue;
    }
    if (char === "/" && body[i + 1] === "/") {
      i = skipLineComment(body, i);
      continue;
    }
    if (char === "/" && body[i + 1] === "*") {
      i = skipBlockComment(body, i);
      continue;
    }
    return false;
  }
  return true;
}

function findEmptyCatches(path: string, text: string): Finding[] {
  const findings: Finding[] = [];
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === "/" && text[i + 1] === "/") {
      i = skipLineComment(text, i);
      continue;
    }
    if (char === "/" && text[i + 1] === "*") {
      i = skipBlockComment(text, i);
      continue;
    }
    if (char === '"' || char === "'") {
      i = skipString(text, i);
      continue;
    }
    if (char === "`") {
      i = skipTemplate(text, i);
      continue;
    }
    if (isIdentifierStart(char)) {
      let end = i + 1;
      while (isIdentifierPart(text[end])) {
        end++;
      }
      if (text.slice(i, end) === "catch") {
        let j = skipWhitespaceAndComments(text, end);
        if (text[j] === "(") {
          j = skipParens(text, j);
          j = skipWhitespaceAndComments(text, j);
        }
        if (text[j] === "{") {
          const afterBrace = skipBraced(text, j);
          const bodyEnd = Math.max(j + 1, afterBrace - 1);
          if (isEmptyBlock(text.slice(j + 1, bodyEnd))) {
            findings.push({
              path,
              line: lineAt(text, i),
              rule: "R1",
              message: "empty catch block",
            });
          }
        }
      }
      i = end;
      continue;
    }
    i++;
  }
  return findings;
}

function addMatches(
  findings: Finding[],
  path: string,
  text: string,
  pattern: RegExp,
  rule: string,
  message: (match: string) => string,
): void {
  for (const match of text.matchAll(pattern)) {
    const index = match.index;
    if (index === undefined) {
      continue;
    }
    findings.push({
      path,
      line: lineAt(text, index),
      rule,
      message: message(match[0]),
    });
  }
}

export function checkSource(path: string, text: string): Finding[] {
  const normalized = normalizePath(path);
  if (isExcluded(normalized)) {
    return [];
  }

  const findings = findEmptyCatches(normalized, text);

  if (isScanned(normalized)) {
    addMatches(
      findings,
      normalized,
      text,
      /\bas\s+any\b|@ts-ignore\b|@ts-expect-error\b/g,
      "R2",
      (match) => `switched-off type check: ${match}`,
    );
  }

  if (isTestFile(normalized) && !normalized.startsWith("src/testing/")) {
    addMatches(
      findings,
      normalized,
      text,
      /\.(?:skip|only|todo)\(|\b(?:test|describe)\.if\(/g,
      "R3",
      (match) => `skipped or conditional test: ${match}`,
    );
  }

  addMatches(
    findings,
    normalized,
    text,
    /\b(?:unwrapOr|valueOr|orElse)\b/g,
    "R6",
    (match) => `forbidden helper name: ${match}`,
  );

  addMatches(findings, normalized, text, /\bexport\s+default\b/g, "R8", () => "default export");

  const consoleRestricted =
    normalized.startsWith("src/") &&
    !normalized.startsWith("src/cli/") &&
    !normalized.startsWith("src/agentcmd/") &&
    !isTestFile(normalized);
  if (consoleRestricted) {
    addMatches(findings, normalized, text, /\bconsole\./g, "R8", () => "console call");
  }

  findings.sort(
    (first, second) => first.line - second.line || first.rule.localeCompare(second.rule),
  );
  return findings;
}

function collectFiles(relativeDirectory: string): string[] {
  const fullDirectory = resolve(root, relativeDirectory);
  if (!existsSync(fullDirectory)) {
    return [];
  }
  const files: string[] = [];
  const walk = (directory: string): void => {
    const entries = readdirSync(directory, { withFileTypes: true });
    entries.sort((first, second) =>
      first.name < second.name ? -1 : first.name > second.name ? 1 : 0,
    );
    for (const entry of entries) {
      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))) {
        files.push(relative(root, fullPath).replaceAll("\\", "/"));
      }
    }
  };
  walk(fullDirectory);
  return files;
}

if (import.meta.main) {
  const files = ["src", "tests", "scripts"].flatMap(collectFiles);
  const findings: Finding[] = [];
  for (const path of files) {
    const text = readFileSync(resolve(root, path), "utf8");
    findings.push(...checkSource(path, text));
  }
  for (const finding of findings) {
    process.stdout.write(`${finding.path}:${finding.line}: ${finding.rule} ${finding.message}\n`);
  }
  process.stdout.write(`${findings.length} findings\n`);
  if (findings.length > 0) {
    process.exit(1);
  }
}
