import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { checkContextFile, checkSource } from "./check-rules";

const root = resolve(import.meta.dir, "..");

test("R1 refuses an empty catch", () => {
  const empty = checkSource("src/a.ts", "try { f() } catch {}\n");
  expect(empty).toHaveLength(1);
  expect(empty[0]?.rule).toBe("R1");
  expect(empty[0]?.line).toBe(1);

  const commented = checkSource("src/a.ts", "try { f() }\ncatch {\n  // ignored\n}\n");
  expect(commented).toHaveLength(1);
  expect(commented[0]?.rule).toBe("R1");
  expect(commented[0]?.line).toBe(2);

  const returns = checkSource("src/a.ts", "try { f() } catch { return; }\n");
  expect(returns).toEqual([]);
});

test("R2 refuses a switched-off type check", () => {
  const snippets = [
    "const value = input as any;\n",
    "// @ts-ignore\nconst value = input;\n",
    "// @ts-expect-error\nconst value = input;\n",
  ];
  for (const snippet of snippets) {
    const findings = checkSource("src/a.ts", snippet);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.rule).toBe("R2");
  }
});

test("R3 refuses a skipped test", () => {
  const skipped = "test." + 'skip("x", () => {});\n';
  const findings = checkSource("src/a.test.ts", skipped);
  expect(findings).toHaveLength(1);
  expect(findings[0]?.rule).toBe("R3");
  expect(checkSource("src/a.ts", skipped)).toEqual([]);
});

test("R6 and R8 refuse their names", () => {
  const unwrapped = checkSource("src/a.ts", "unwrapOr(value, 0);\n");
  expect(unwrapped).toHaveLength(1);
  expect(unwrapped[0]?.rule).toBe("R6");

  const defaultExport = checkSource("src/a.ts", "export default 1;\n");
  expect(defaultExport).toHaveLength(1);
  expect(defaultExport[0]?.rule).toBe("R8");

  const consoleFinding = checkSource("src/controller/a.ts", 'console.log("x");\n');
  expect(consoleFinding).toHaveLength(1);
  expect(consoleFinding[0]?.rule).toBe("R8");

  expect(checkSource("src/cli/a.ts", 'console.log("x");\n')).toEqual([]);
});

test("the tree has no finding", async () => {
  const child = Bun.spawn(["bun", "scripts/check-rules.ts"], {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  expect(exitCode).toBe(0);
  expect(stdout.trim()).toBe("0 findings");
  expect(stderr).toBe("");
});

test("R4 refuses an import across a border", () => {
  const sharedToController = checkSource(
    "src/shared/a.ts",
    'import { b } from "../controller/b";\n',
  );
  expect(sharedToController).toHaveLength(1);
  expect(sharedToController[0]?.rule).toBe("R4");

  const windowToServer = checkSource("src/window/a.ts", 'import { b } from "../server/b";\n');
  expect(windowToServer).toHaveLength(1);
  expect(windowToServer[0]?.rule).toBe("R4");

  expect(checkSource("src/server/a.ts", 'import { b } from "../controller/b";\n')).toEqual([]);
});

test("R4 permits all imports in a test file", () => {
  const findings = checkSource(
    "src/shared/a.test.ts",
    'import { TestClock } from "../testing/test-clock";\n',
  );
  expect(findings).toEqual([]);
});

test("R5 refuses a switch on kind without assertNever", () => {
  const missing = `switch (r.kind) {
  case "success":
    return 1;
  case "failure":
    return 2;
  case "unknown":
    return 3;
}
`;
  const withoutDefault = checkSource("src/controller/a.ts", missing);
  expect(withoutDefault).toHaveLength(1);
  expect(withoutDefault[0]?.rule).toBe("R5");

  const withDefault = `switch (r.kind) {
  case "success":
    return 1;
  case "failure":
    return 2;
  case "unknown":
    return 3;
  default:
    return assertNever(r);
}
`;
  expect(checkSource("src/controller/a.ts", withDefault)).toEqual([]);
});

test("R7 refuses a direct use of time", () => {
  const controller = checkSource("src/controller/a.ts", "const now = Date.now();\n");
  expect(controller).toHaveLength(1);
  expect(controller[0]?.rule).toBe("R7");

  expect(checkSource("src/shared/clock.ts", "const now = Date.now();\n")).toEqual([]);
});

test("R9 refuses a changed context file", () => {
  const temporaryRoot = mkdtempSync(join(tmpdir(), "check-rules-context-"));
  try {
    mkdirSync(join(temporaryRoot, "docs", "build"), { recursive: true });
    writeFileSync(join(temporaryRoot, "AGENTS.md"), "same\n");
    writeFileSync(join(temporaryRoot, "docs", "build", "AGENTS.md"), "same\n");
    expect(checkContextFile(temporaryRoot)).toEqual([]);

    writeFileSync(join(temporaryRoot, "docs", "build", "AGENTS.md"), "different\n");
    const findings = checkContextFile(temporaryRoot);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.rule).toBe("R9");
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
});
