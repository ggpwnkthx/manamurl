import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { Bug } from "../../shared/bug";
import { type BuildSettings, baseImageDefinition } from "./base-image";
import { imageName } from "./image-name";
import { DEFAULT_OS_IMAGE, PINS } from "./pins";
import { helperImageDefinition, workspaceImageDefinition } from "./workspace-image";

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

function joinedLines(text: string): string[] {
  const lines: string[] = [];
  let pending = "";
  for (const raw of text.split("\n")) {
    const line = pending === "" ? raw : `${pending} ${raw.trimStart()}`;
    const trimmedEnd = line.trimEnd();
    if (trimmedEnd.endsWith("\\")) {
      pending = trimmedEnd.slice(0, -1).trimEnd();
    } else {
      lines.push(line);
      pending = "";
    }
  }
  if (pending !== "") {
    lines.push(pending);
  }
  return lines;
}

function stageNames(text: string): string[] {
  const names: string[] = [];
  for (const line of joinedLines(text)) {
    const trimmed = line.trimStart();
    if (!trimmed.startsWith("FROM ")) {
      continue;
    }
    const match = /\sAS\s+(\S+)/i.exec(trimmed);
    if (match?.[1] !== undefined) {
      names.push(match[1]);
    }
  }
  return names;
}

test("TST-51: each download of a definition has an integrity check", () => {
  const images = resolve(import.meta.dir, "../../../images");
  const files = filesBelow(images);
  const entries: { file: string; line: string }[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    expect(text).not.toContain("nogpgcheck");
    for (const line of joinedLines(text)) {
      const trimmed = line.trimStart();
      if (trimmed.startsWith("#") || line.includes("install-packages.sh")) {
        continue;
      }
      if (
        line.includes("curl ") ||
        line.includes("wget") ||
        line.includes("apt-get") ||
        line.includes("npm install") ||
        line.includes("ADD ") ||
        trimmed.startsWith("FROM ")
      ) {
        entries.push({ file, line });
      }
    }
  }
  for (const entry of entries) {
    const name = basename(entry.file);
    const trimmed = entry.line.trimStart();
    if (entry.line.includes("curl ")) {
      expect(name).toBe("fetch-package.sh");
    }
    if (entry.line.includes("apt-get")) {
      expect(["install-packages.sh", "fetch-clients.sh", "prepare-custom.sh"]).toContain(name);
    }
    if (trimmed.startsWith("FROM ")) {
      const source = trimmed.split(/\s+/)[1] ?? "";
      const stages = stageNames(readFileSync(entry.file, "utf8"));
      const isParameter = /^\$\{(OS_IMAGE|BASE_IMAGE|FROM_IMAGE)\}$/.test(source);
      expect(isParameter || stages.includes(source)).toBe(true);
    }
    expect(entry.line).not.toContain("wget");
    expect(entry.line).not.toContain("npm install");
    expect(entry.line).not.toContain("ADD ");
  }
});

test("IMG-4: a definition exists for each processor type", () => {
  const settings: BuildSettings = {
    osImage: DEFAULT_OS_IMAGE,
    registry: "https://registry.npmjs.org",
    certificates: [],
    processor: "x86_64",
  };
  const intel = baseImageDefinition(settings, PINS);
  const arm = baseImageDefinition({ ...settings, processor: "arm64" }, PINS);
  expect(intel.args.NODE_NAME).not.toBe(arm.args.NODE_NAME);
  expect(intel.args.BUN_NAME).not.toBe(arm.args.BUN_NAME);
  expect(imageName(intel)).not.toBe(imageName(arm));
});

test("IMG-2: a program outside the directory is refused", () => {
  const settings: BuildSettings = {
    osImage: DEFAULT_OS_IMAGE,
    registry: "https://registry.npmjs.org",
    certificates: [],
    processor: "x86_64",
  };
  const programs = [{ path: "/usr/bin/x", mode: 0o755, contents: new Uint8Array() }];
  expect(() => workspaceImageDefinition(DEFAULT_OS_IMAGE, programs, settings)).toThrow(Bug);
  expect(() => helperImageDefinition(DEFAULT_OS_IMAGE, programs, settings)).toThrow(Bug);
});

test("TST-51: the engine image downloads only through the checked scripts", () => {
  const file = resolve(import.meta.dir, "../../../images/engine/Containerfile");
  const text = readFileSync(file, "utf8");
  const lines = joinedLines(text)
    .map((line) => line.trimStart())
    .filter((line) => !line.startsWith("#"));
  expect(lines.filter((line) => line.includes("install-packages.sh")).length).toBe(1);
  for (const line of lines) {
    expect(line).not.toContain("curl");
    expect(line).not.toContain("wget");
    expect(line).not.toContain("npm");
    expect(line).not.toContain("ADD http");
  }
});
