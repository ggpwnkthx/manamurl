import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix, relative, resolve } from "node:path";

export type Finding = {
  path: string;
  line: number;
  rule: string;
  message: string;
};

const SCANNED_ROOTS = ["src/", "tests/", "scripts/"];
const EXCLUDED_PATHS = new Set(["scripts/check-rules.ts", "scripts/check-rules.test.ts"]);
const FIXTURES_PREFIX = "src/testing/fixtures/";
const ALL_COMPONENTS = [
  "shared",
  "controller",
  "server",
  "cli",
  "supervisor",
  "agentcmd",
  "container",
  "window",
  "testing",
] as const;
const IMPORT_ALLOWED: Record<string, readonly string[]> = {
  shared: [],
  controller: ["shared"],
  server: ["shared", "controller"],
  cli: ["shared", "server", "controller"],
  supervisor: ["shared"],
  agentcmd: ["shared"],
  container: ["shared", "supervisor", "agentcmd"],
  window: ["shared"],
  testing: ALL_COMPONENTS,
};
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

function componentOf(path: string): string | undefined {
  const parts = path.split("/");
  if (parts[0] !== "src") {
    return undefined;
  }
  return parts[1];
}

function findImportBorders(path: string, text: string): Finding[] {
  const findings: Finding[] = [];
  if (!path.startsWith("src/") || path.startsWith("src/testing/") || isTestFile(path)) {
    return findings;
  }
  const sourceComponent = componentOf(path);
  if (sourceComponent === undefined || IMPORT_ALLOWED[sourceComponent] === undefined) {
    return findings;
  }
  const allowed = IMPORT_ALLOWED[sourceComponent];
  const pattern = /\bimport\b[^;]*?\bfrom\s+["']([^"']+)["']/g;
  for (const match of text.matchAll(pattern)) {
    const specifier = match[1];
    if (specifier === undefined || !specifier.startsWith(".") || match.index === undefined) {
      continue;
    }
    const target = normalizePath(posix.normalize(posix.join(posix.dirname(path), specifier)));
    const targetComponent = componentOf(target);
    if (targetComponent === undefined || targetComponent === sourceComponent) {
      continue;
    }
    if (!allowed.includes(targetComponent)) {
      findings.push({
        path,
        line: lineAt(text, match.index),
        rule: "R4",
        message: `import across component border: ${specifier}`,
      });
    }
  }
  return findings;
}

function findKindSwitches(path: string, text: string): Finding[] {
  const findings: Finding[] = [];
  const pattern = /\bswitch\s*\(/g;
  for (const match of text.matchAll(pattern)) {
    if (match.index === undefined) {
      continue;
    }
    const openParen = match.index + match[0].length - 1;
    const afterParens = skipParens(text, openParen);
    const expression = text.slice(openParen + 1, Math.max(openParen + 1, afterParens - 1)).trim();
    if (!expression.endsWith(".kind")) {
      continue;
    }
    const braceStart = skipWhitespaceAndComments(text, afterParens);
    if (text[braceStart] !== "{") {
      continue;
    }
    const afterBrace = skipBraced(text, braceStart);
    const body = text.slice(braceStart + 1, Math.max(braceStart + 1, afterBrace - 1));
    if (!body.includes("assertNever(")) {
      findings.push({
        path,
        line: lineAt(text, match.index),
        rule: "R5",
        message: "switch on kind without assertNever",
      });
    }
  }
  return findings;
}

function findDirectTimeOrRandom(path: string, text: string): Finding[] {
  const findings: Finding[] = [];
  if (
    !path.startsWith("src/") ||
    path === "src/shared/clock.ts" ||
    path === "src/shared/id-source.ts" ||
    path.startsWith("src/testing/") ||
    isTestFile(path)
  ) {
    return findings;
  }
  const patterns = [
    /\bDate\.now\b/g,
    // new Date(<value>) converts a time that came from a Clock and is permitted (conventions 5.6).
    /\bnew\s+Date\s*\(\s*\)/g,
    /\bMath\.random\b/g,
    /\bcrypto\.randomUUID\b/g,
  ];
  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) {
      if (match.index === undefined) {
        continue;
      }
      findings.push({
        path,
        line: lineAt(text, match.index),
        rule: "R7",
        message: `direct use of time or random values: ${match[0]}`,
      });
    }
  }
  return findings;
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

  const findings = [
    ...findEmptyCatches(normalized, text),
    ...findImportBorders(normalized, text),
    ...findKindSwitches(normalized, text),
    ...findDirectTimeOrRandom(normalized, text),
  ];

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

export function checkContextFile(rootDirectory: string): Finding[] {
  const rootContext = join(rootDirectory, "AGENTS.md");
  const buildContext = join(rootDirectory, "docs", "build", "AGENTS.md");
  if (!existsSync(rootContext) || !existsSync(buildContext)) {
    return [
      {
        path: "AGENTS.md",
        line: 1,
        rule: "R9",
        message: "context file is absent",
      },
    ];
  }
  const rootText = readFileSync(rootContext);
  const buildText = readFileSync(buildContext);
  if (!rootText.equals(buildText)) {
    return [
      {
        path: "AGENTS.md",
        line: 1,
        rule: "R9",
        message: "AGENTS.md differs from docs/build/AGENTS.md",
      },
    ];
  }
  return [];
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
  findings.push(...checkContextFile(process.cwd()));
  for (const finding of findings) {
    process.stdout.write(`${finding.path}:${finding.line}: ${finding.rule} ${finding.message}\n`);
  }
  process.stdout.write(`${findings.length} findings\n`);
  if (findings.length > 0) {
    process.exit(1);
  }
}
