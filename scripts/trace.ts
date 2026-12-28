import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { Bug } from "../src/shared/bug";

const MILESTONE_DIRECTORIES = [
  "m0-foundation",
  "m1-hosts",
  "m2-workspace",
  "m3-agent",
  "m4-window",
  "m5-orchestration",
  "m6-release",
];

export function parseRequirements(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed === "" || trimmed.toLowerCase() === "none") {
    return [];
  }
  const identifiers: string[] = [];
  for (const group of trimmed.split(";")) {
    const part = group.trim();
    if (part === "" || part.toLowerCase() === "none") {
      continue;
    }
    const groupMatch = /^([A-Z]+)\s+(.+)$/.exec(part);
    if (!groupMatch) {
      continue;
    }
    const prefix = groupMatch[1] ?? "";
    const list = groupMatch[2] ?? "";
    for (const item of list.split(",")) {
      const rangeMatch = /^(\d+)(?:-(\d+))?$/.exec(item.trim());
      if (!rangeMatch) {
        continue;
      }
      const start = Number(rangeMatch[1]);
      const endText = rangeMatch[2];
      const end = endText === undefined ? start : Number(endText);
      for (let n = start; n <= end; n++) {
        identifiers.push(`${prefix}-${n}`);
      }
    }
  }
  return identifiers;
}

export function sprintFile(sprint: string): string {
  const match = /^M(\d+)-S(\d+)([a-z]?)$/.exec(sprint);
  if (!match) {
    throw new Bug(`unknown sprint: ${sprint}`);
  }
  const milestone = Number(match[1]);
  const directory = MILESTONE_DIRECTORIES[milestone];
  if (directory === undefined) {
    throw new Bug(`unknown milestone: ${sprint}`);
  }
  const number = (match[2] ?? "").padStart(2, "0");
  const suffix = match[3] ?? "";
  return `docs/build/${directory}/sprint-${number}${suffix}.md`;
}

function toPosix(path: string): string {
  return path.split(sep).join("/");
}

function collectTestFiles(root: string): string[] {
  const files: string[] = [];
  const excluded = toPosix(relative(root, join(root, "src/testing/fixtures")));

  function walk(directory: string): void {
    if (!existsSync(directory)) {
      return;
    }
    const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const fullPath = join(directory, entry.name);
      const rel = toPosix(relative(root, fullPath));
      if (rel === excluded || rel.startsWith(`${excluded}/`)) {
        continue;
      }
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (
        entry.isFile() &&
        (entry.name.endsWith(".test.ts") || entry.name.endsWith(".test.tsx"))
      ) {
        files.push(fullPath);
      }
    }
  }

  for (const scannedRoot of ["src", "tests", "scripts"]) {
    walk(join(root, scannedRoot));
  }
  return files;
}

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === "\n") {
      line++;
    }
  }
  return line;
}

function testNames(text: string): { name: string; line: number }[] {
  const names: { name: string; line: number }[] = [];
  const callPattern = /(^|[^\w$.])(?:test|it)\s*\(\s*/g;
  let match = callPattern.exec(text);
  while (match !== null) {
    const callIndex = match.index + (match[1]?.length ?? 0);
    const quoteIndex = callPattern.lastIndex;
    const quote = text[quoteIndex];
    if (quote === '"' || quote === "'" || quote === "`") {
      let i = quoteIndex + 1;
      let name = "";
      while (i < text.length) {
        const char = text[i];
        if (char === "\\") {
          name += text[i + 1] ?? "";
          i += 2;
          continue;
        }
        if (char === quote) {
          break;
        }
        if (char !== undefined) {
          name += char;
        }
        i++;
      }
      names.push({ name, line: lineOf(text, callIndex) });
      callPattern.lastIndex = i + 1;
    }
    match = callPattern.exec(text);
  }
  return names;
}

export function findTests(root: string): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const file of collectTestFiles(root)) {
    const rel = toPosix(relative(root, file));
    const text = readFileSync(file, "utf8");
    for (const { name, line } of testNames(text)) {
      const prefixMatch = /^([A-Z][A-Z0-9]*-\d+(?:\s+[A-Z][A-Z0-9]*-\d+)*)\s*:/.exec(
        name.trimStart(),
      );
      if (!prefixMatch) {
        continue;
      }
      const identifiers = (prefixMatch[1] ?? "").split(/\s+/);
      const place = `${rel}:${line}`;
      for (const identifier of identifiers) {
        const places = result.get(identifier) ?? [];
        places.push(place);
        result.set(identifier, places);
      }
    }
  }
  return result;
}

export function sprintRequirements(
  root: string,
  sprint: string,
): { wanted: string[]; excused: Map<string, string> } {
  const path = join(root, sprintFile(sprint));
  const text = readFileSync(path, "utf8");
  const lines = text.split(/\r?\n/);
  let wanted: string[] = [];
  for (const line of lines) {
    if (line.startsWith("Requirements:")) {
      wanted = parseRequirements(line.slice("Requirements:".length));
      break;
    }
  }
  const excused = new Map<string, string>();
  let section: string | null = null;
  for (const line of lines) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      const title = heading[1] ?? "";
      if (title === "Carried") {
        section = "carried";
      } else if (title === "Not by test") {
        section = "not by test";
      } else {
        section = null;
      }
      continue;
    }
    if (section === null || !line.trimStart().startsWith("|")) {
      continue;
    }
    const cells = line.split("|");
    const first = (cells[1] ?? "").trim();
    const identifier =
      /^`?([A-Z][A-Z0-9]*-\d+)`?$/.exec(first) ?? /\b([A-Z][A-Z0-9]*-\d+)\b/.exec(first);
    if (identifier?.[1] !== undefined) {
      excused.set(identifier[1], section);
    }
  }
  return { wanted, excused };
}

function requirementsInSpecs(root: string, prefix?: string): string[] {
  const found: string[] = [];
  const directory = join(root, "docs/specs");

  function walk(current: string): void {
    if (!existsSync(current)) {
      return;
    }
    const entries = readdirSync(current, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".md")) {
        const text = readFileSync(fullPath, "utf8");
        for (const line of text.split(/\r?\n/)) {
          const match = /^-\s+\*\*([A-Z][A-Z0-9]*-\d+)\*\*/.exec(line);
          const identifier = match?.[1];
          if (identifier === undefined) {
            continue;
          }
          if (prefix !== undefined && !identifier.startsWith(`${prefix}-`)) {
            continue;
          }
          if (!found.includes(identifier)) {
            found.push(identifier);
          }
        }
      }
    }
  }

  walk(directory);
  return found;
}

function main(): void {
  const argument = process.argv[2];
  if (argument === undefined) {
    console.error("usage: bun run trace <sprint | three capital letters | identifier>");
    process.exit(2);
  }
  const root = process.cwd();
  const tests = findTests(root);
  let wanted: string[];
  let excused = new Map<string, string>();

  if (/^M\d+-S\d+[a-z]?$/.test(argument)) {
    const requirements = sprintRequirements(root, argument);
    wanted = requirements.wanted;
    excused = requirements.excused;
  } else if (/^[A-Z]{3}$/.test(argument)) {
    wanted = requirementsInSpecs(root, argument);
  } else if (/^[A-Z][A-Z0-9]*-\d+$/.test(argument)) {
    wanted = [argument];
  } else {
    console.error(`unknown argument: ${argument}`);
    process.exit(2);
  }

  let missing = 0;
  for (const identifier of wanted) {
    const places = tests.get(identifier) ?? [];
    if (places.length > 0) {
      console.log(`${identifier}  ${places.length} tests  ${places[0]}`);
    } else if (excused.has(identifier)) {
      console.log(`${identifier}  ${excused.get(identifier)}`);
    } else {
      console.log(`${identifier}  NO TEST`);
      missing++;
    }
  }
  console.log(`${missing} requirements without a test`);
  process.exit(missing > 0 ? 1 : 0);
}

if (import.meta.main) {
  main();
}
