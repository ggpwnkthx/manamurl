import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, readFileSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { readEngine } from "../../src/controller/engine-results/engine";
import { readEngineFacts } from "../../src/controller/hosts/engine-facts";
import { type DeviceMode, readSystemFacts } from "../../src/controller/hosts/system-facts";
import { forEachTarget } from "../../src/testing/e2e-target";

const decoder = new TextDecoder();

function expectedDeviceMode(file: string): DeviceMode | undefined {
  try {
    accessSync(dirname(file), constants.R_OK);
  } catch {
    return undefined;
  }
  let mode: number;
  try {
    mode = statSync(file).mode & 0o777;
  } catch {
    return "absent";
  }
  return (mode & 0o666) === 0o666 ? "open" : "closed";
}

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

  test("HST-16: the script reads each fact of this machine", async () => {
    const result = await readSystemFacts(target.engine.route, target.engine.clock);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(`the system facts were ${result.kind}`);
    }
    const facts = result.value;

    const expectedProcessors = Number(execFileSync("nproc", { encoding: "utf8" }).trim());
    expect(facts.processors).toEqual({
      known: true,
      value: expectedProcessors,
      at: expect.any(Number),
    });

    const meminfo = readFileSync("/proc/meminfo", "utf8");
    const match = /^MemTotal:\s+(\d+)/m.exec(meminfo);
    expect(match).not.toBeNull();
    if (match === null) {
      throw new Error("MemTotal is absent from /proc/meminfo");
    }
    const expectedMemory = Number(match[1]) * 1024;
    expect(facts.memoryBytes).toEqual({
      known: true,
      value: expectedMemory,
      at: expect.any(Number),
    });

    expect(facts.kernelSeccomp).toEqual({ known: true, value: true, at: expect.any(Number) });

    for (const [path, fact] of [
      ["/dev/net/tun", facts.tunDevice],
      ["/dev/fuse", facts.fuseDevice],
    ] as const) {
      const expected = expectedDeviceMode(path);
      if (expected === undefined) {
        expect(fact.known).toBe(false);
      } else {
        expect(fact).toEqual({ known: true, value: expected, at: expect.any(Number) });
      }
    }
  });
});
