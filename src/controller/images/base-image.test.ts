import { expect, test } from "bun:test";
import { type BuildSettings, baseImageDefinition } from "./base-image";
import { DEFAULT_OS_IMAGE, PINS } from "./pins";

const settings: BuildSettings = {
  osImage: DEFAULT_OS_IMAGE,
  registry: "https://npm.example",
  certificates: [],
  processor: "x86_64",
};

test("IMG-16: the definition has one address for all packages", () => {
  const definition = baseImageDefinition(settings, PINS);
  expect(definition.args.REGISTRY).toBe("https://npm.example");
  for (const [name, value] of Object.entries(definition.args)) {
    expect(`${name}=${value}`).not.toContain("registry.npmjs.org");
  }
  for (const file of definition.files) {
    expect(new TextDecoder().decode(file.contents)).not.toContain("registry.npmjs.org");
  }
});

test("TST-31: each package has its pinned hash in the definition", () => {
  for (const processor of ["x86_64", "arm64"] as const) {
    const definition = baseImageDefinition({ ...settings, processor }, PINS);
    expect(definition.args.NODE_INTEGRITY).toBe(PINS.packages.node[processor].integrity);
    expect(definition.args.BUN_INTEGRITY).toBe(PINS.packages.bun[processor].integrity);
    expect(definition.args.NPM_INTEGRITY).toBe(PINS.packages.npm.integrity);
  }
});
