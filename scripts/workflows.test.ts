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
  expect(workflow).toContain(
    "if: github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name != github.repository",
  );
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

function readE2eWorkflow(): string {
  return readFileSync(new URL("../.github/workflows/e2e.yml", import.meta.url), "utf8");
}

test("TST-52: the end-to-end workflow starts for each change to the main branch", () => {
  const e2e = readE2eWorkflow();
  expect(e2e).toMatch(/^on:\s*$/m);
  expect(e2e).toMatch(/^ {2}push:\s*$/m);
  const branches = e2e.match(/^ {4}branches:\s*(.+?)\s*$/m);
  expect(branches?.[1]).toBe("[main]");
  expect(e2e).toMatch(/run:\s*bun run test:e2e\s*$/m);
});

test("TST-58: the end-to-end workflow does not permit an absent browser", () => {
  const e2e = readE2eWorkflow();
  const value = e2e.match(/MANAMURL_E2E_REQUIRE_BROWSER:\s*["']?([^"'\s]+)["']?/);
  expect(value?.[1]).toBe("1");
});
