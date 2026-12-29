import { expect, test } from "bun:test";
import { DEFAULT_OS_IMAGE, PINS, pinsSchema } from "./pins";

test("TST-59: the default operating system image has a digest", () => {
  expect(DEFAULT_OS_IMAGE).toMatch(/^docker\.io\/library\/ubuntu@sha256:[0-9a-f]{64}$/);
});

test("TST-30: each package has an exact version and a hash", () => {
  expect(pinsSchema.safeParse(PINS).success).toBe(true);

  const caret = {
    ...PINS,
    packages: {
      ...PINS.packages,
      npm: { ...PINS.packages.npm, version: "^1.2.3" },
    },
  };
  expect(pinsSchema.safeParse(caret).success).toBe(false);

  const latest = {
    ...PINS,
    packages: {
      ...PINS.packages,
      npm: { ...PINS.packages.npm, version: "latest" },
    },
  };
  expect(pinsSchema.safeParse(latest).success).toBe(false);

  const badIntegrity = {
    ...PINS,
    packages: {
      ...PINS.packages,
      npm: { ...PINS.packages.npm, integrity: "sha1-abc=" },
    },
  };
  expect(pinsSchema.safeParse(badIntegrity).success).toBe(false);
});
