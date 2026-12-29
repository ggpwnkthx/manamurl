import { expect, test } from "bun:test";
import { runProgram } from "../../src/testing/run-program";
import { makePins, type RegistryPackage } from "./newest-pins";

function integrity(label: string): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+/";
  let result = "";
  for (let index = 0; index < 86; index += 1) {
    result += alphabet[(index + label.length) % alphabet.length] ?? "A";
  }
  return `sha512-${result}==`;
}

function registryPackage(versions: Record<string, string>): RegistryPackage {
  return {
    versions: Object.fromEntries(
      Object.entries(versions).map(([version, hash]) => [version, { dist: { integrity: hash } }]),
    ),
  };
}

test("TST-59: the newest values come from the answers of the registries", () => {
  const digest = `sha256:${"a".repeat(64)}`;
  const nodeX64 = registryPackage({
    "24.1.0": integrity("node-x64-24.1.0"),
    "24.2.0": integrity("node-x64-24.2.0"),
    "25.0.0": integrity("node-x64-25.0.0"),
    "26.0.0-rc.1": integrity("node-x64-26.0.0-rc.1"),
  });
  const nodeArm64 = registryPackage({
    "24.1.0": integrity("node-arm64-24.1.0"),
    "24.2.0": integrity("node-arm64-24.2.0"),
    "25.0.0": integrity("node-arm64-25.0.0"),
    "26.0.0-rc.1": integrity("node-arm64-26.0.0-rc.1"),
  });
  const bunX64 = registryPackage({
    "1.9.0": integrity("bun-x64-1.9.0"),
    "1.10.0": integrity("bun-x64-1.10.0"),
  });
  const bunArm64 = registryPackage({
    "1.9.0": integrity("bun-arm64-1.9.0"),
    "1.10.0": integrity("bun-arm64-1.10.0"),
  });
  const npmIntegrity = integrity("npm-11.0.0");
  const npm = registryPackage({ "11.0.0": npmIntegrity });

  const pins = makePins(digest, {
    "node-linux-x64": nodeX64,
    "node-linux-arm64": nodeArm64,
    "@oven/bun-linux-x64": bunX64,
    "@oven/bun-linux-aarch64": bunArm64,
    npm,
  });

  expect(pins.osImage).toEqual({ name: "docker.io/library/ubuntu", digest });
  expect(pins.packages.node).toEqual({
    version: "24.2.0",
    x86_64: { name: "node-linux-x64", integrity: integrity("node-x64-24.2.0") },
    arm64: { name: "node-linux-arm64", integrity: integrity("node-arm64-24.2.0") },
  });
  expect(pins.packages.bun).toEqual({
    version: "1.10.0",
    x86_64: { name: "@oven/bun-linux-x64", integrity: integrity("bun-x64-1.10.0") },
    arm64: { name: "@oven/bun-linux-aarch64", integrity: integrity("bun-arm64-1.10.0") },
  });
  expect(pins.packages.npm).toEqual({
    version: "11.0.0",
    name: "npm",
    integrity: npmIntegrity,
  });
});

test("TST-59: the tool contacts a server only with permission", async () => {
  const result = await runProgram(["bun", "scripts/images/newest-pins.ts"], {
    env: { MANAMURL_ALLOW_PUBLIC: "" },
  });
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value.exitCode).toBe(1);
    expect(result.value.stderr.trim()).toBe(
      "Set MANAMURL_ALLOW_PUBLIC=1 to contact registry.npmjs.org.",
    );
  }
});
