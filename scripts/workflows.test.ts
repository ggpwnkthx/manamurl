import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const workflow = readFileSync(new URL("../.github/workflows/check.yml", import.meta.url), "utf8");
const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { scripts: Record<string, string> };

test("TST-46: the check workflow starts for each change and runs the check", () => {
  expect(workflow).toMatch(/^name:\s*check\s*$/m);
  expect(workflow).toMatch(/^on:\s*$/m);
  expect(workflow).toMatch(/^ {2}push:\s*$/m);
  expect(workflow).toMatch(/^ {2}pull_request:\s*$/m);
  expect(workflow).not.toMatch(/\bbranches\s*:/);
  expect(workflow).toMatch(/runs-on:\s*ubuntu-24\.04/);
  expect(workflow).toMatch(/bun-version-file:\s*\.bun-version/);
  expect(workflow).toMatch(/run:\s*bun run check\s*$/m);
});

test("TST-46: the check has the type check, the unit suite and the product build", () => {
  const check = packageJson.scripts.check;
  expect(check).toBeDefined();
  expect(check).toContain("typecheck");
  expect(check).toContain("test");
  expect(check).toContain("build");
});
