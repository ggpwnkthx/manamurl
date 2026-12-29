import { expect, test } from "bun:test";
import { existsSync, statSync } from "node:fs";
import { readEngine } from "../../src/controller/engine-results/engine";
import { readEngineFacts } from "../../src/controller/hosts/engine-facts";
import { forEachTarget } from "../../src/testing/e2e-target";

const decoder = new TextDecoder();

forEachTarget("host imports", (target) => {
  test("HST-16: the real engine gives its facts", async () => {
    const factsResult = await readEngineFacts(target.engine);
    expect(factsResult.kind).toBe("success");
    if (factsResult.kind !== "success") {
      throw new Error(`the engine facts were ${factsResult.kind}`);
    }
    const facts = factsResult.value;

    const versionResult = await readEngine(target.engine, {
      args: ["version", "--format", "{{.Client.Version}}"],
    });
    expect(versionResult.kind).toBe("success");
    if (versionResult.kind !== "success" || !versionResult.value.found) {
      throw new Error("the engine did not give its version");
    }
    const expectedVersion = decoder.decode(versionResult.value.item.stdout).trim();

    expect(facts.version).toEqual({ known: true, value: expectedVersion, at: expect.any(Number) });
    expect(facts.rootless).toEqual({ known: true, value: true, at: expect.any(Number) });
    expect(facts.seccomp).toEqual({ known: true, value: true, at: expect.any(Number) });
    expect(facts.volumeLocation.known).toBe(true);
    if (facts.volumeLocation.known) {
      expect(existsSync(facts.volumeLocation.value)).toBe(true);
      expect(statSync(facts.volumeLocation.value).isDirectory()).toBe(true);
    }
  });
});
