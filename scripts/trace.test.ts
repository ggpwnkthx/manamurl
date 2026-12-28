import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { findTests, parseRequirements, sprintFile } from "./trace";

function makeRoot(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "trace-test-"));
  for (const [path, content] of Object.entries(files)) {
    const fullPath = join(root, path);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content);
  }
  return root;
}

function runTrace(root: string, argument: string): { exitCode: number; stdout: string } {
  const script = resolve(import.meta.dir, "trace.ts");
  const result = Bun.spawnSync(["bun", script, argument], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  return { exitCode: result.exitCode ?? -1, stdout: result.stdout.toString() };
}

function sprintText(requirements: string, carried: boolean): string {
  const carriedSection = carried
    ? "## Carried\n\n| Requirement | What is left | Target sprint |\n| --- | --- | --- |\n| ISO-2 | later | M4-S1 |\n"
    : "## Carried\n\nNone.\n";
  return `# M2-S1 Test\n\nMilestone: M2 workspace\nSprint: M2-S1\nDepends on: none\nRequirements: ${requirements}\nSpecifications: none\nTasks: 1\nNew dependencies: none\n\n## Tasks\n\n${carriedSection}\n## Not by test\n\nNone.\n`;
}

test("parseRequirements reads the short form", () => {
  expect(parseRequirements("ISO 1-3, 40; DAT 20")).toEqual([
    "ISO-1",
    "ISO-2",
    "ISO-3",
    "ISO-40",
    "DAT-20",
  ]);
  expect(parseRequirements("DAT 20")).toEqual(["DAT-20"]);
  expect(parseRequirements("none")).toEqual([]);
});

test("sprintFile gives the path of a sprint", () => {
  expect(sprintFile("M2-S1")).toBe("docs/build/m2-workspace/sprint-01.md");
  expect(sprintFile("M6-S8b")).toBe("docs/build/m6-release/sprint-08b.md");
});

test("findTests reads test names", () => {
  const root = makeRoot({
    "src/sample.test.ts": [
      'import { expect, test } from "bun:test";',
      'test("ENG-12 ENG-13: two identifiers", () => { expect(1).toBe(1); });',
      'test("no identifiers here", () => { expect(1).toBe(1); });',
    ].join("\n"),
  });
  try {
    const tests = findTests(root);
    expect(tests.get("ENG-12")).toEqual(["src/sample.test.ts:2"]);
    expect(tests.get("ENG-13")).toEqual(["src/sample.test.ts:2"]);
    expect(tests.size).toBe(2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a sprint with a carried row passes", () => {
  const root = makeRoot({
    "docs/build/m2-workspace/sprint-01.md": sprintText("ISO 1-2", true),
    "src/iso.test.ts": [
      'import { expect, test } from "bun:test";',
      'test("ISO-1: first reason", () => { expect(1).toBe(1); });',
    ].join("\n"),
  });
  try {
    const result = runTrace(root, "M2-S1");
    expect(result.exitCode).toBe(0);
    const lines = result.stdout.trim().split("\n");
    expect(lines.at(-1)).toBe("0 requirements without a test");
    expect(lines).toContain("ISO-2  carried");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a requirement without a test fails", () => {
  const root = makeRoot({
    "docs/build/m2-workspace/sprint-01.md": sprintText("ISO 1-2", false),
    "src/iso.test.ts": [
      'import { expect, test } from "bun:test";',
      'test("ISO-1: first reason", () => { expect(1).toBe(1); });',
    ].join("\n"),
  });
  try {
    const result = runTrace(root, "M2-S1");
    expect(result.exitCode).toBe(1);
    const lines = result.stdout.trim().split("\n");
    expect(lines).toContain("ISO-2  NO TEST");
    expect(lines.at(-1)).toBe("1 requirements without a test");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
