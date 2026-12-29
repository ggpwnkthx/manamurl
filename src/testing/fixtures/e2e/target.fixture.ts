import { appendFileSync } from "node:fs";
import { test } from "bun:test";
import { forEachTarget } from "../../e2e-target";

forEachTarget("fixture", (target) => {
  test("writes home", () => {
    const homesPath = process.env.TARGET_HOMES;
    if (homesPath !== undefined) {
      appendFileSync(homesPath, `${target.home}\n`);
    }
  });
});
