import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { checkSource } from "./check-rules";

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
