import { expect, test } from "bun:test";
import {
  checkSettings,
  isAllowlistName,
  type KnownValues,
  PROJECT_SETTINGS,
  type ProjectSettingKey,
} from "./project-settings";

const known: KnownValues = {
  harness: "claude",
  hosts: new Set(["local"]),
  branches: new Set(["main"]),
  harnesses: new Set(["claude"]),
  modelPermitted: (harness, model) => harness === "claude" && model === "good-model",
};

test("PRJ-9: each row of table 1 has a good and a bad value", () => {
  const table: Record<ProjectSettingKey, { good: unknown; bad: unknown }> = {
    name: { good: "shop", bad: "a".repeat(101) },
    mainBranch: { good: "main", bad: "nope" },
    host: { good: "local", bad: "missing" },
    harness: { good: "claude", bad: "missing" },
    model: { good: "good-model", bad: "bad-model" },
    nested: { good: true, bad: "on" },
    networkMode: { good: "allowlist", bad: "all" },
    allow: { good: ["example.com"], bad: ["*"] },
    memoryMb: { good: 1024, bad: 1023 },
    cpus: { good: 2, bad: 0 },
    pids: { good: 256, bad: 255 },
    image: { good: "docker.io/espressif/idf:v6.0", bad: "-x" },
    newerImages: { good: false, bad: "on" },
    setup: { good: "bun install", bad: "a".repeat(4097) },
    testCommand: { good: "bun test", bad: "a".repeat(4097) },
    testMinutes: { good: 60, bad: 61 },
    ports: { good: [1], bad: [65536] },
    publish: { good: "deny", bad: "maybe" },
    publicSkills: { good: "off", bad: "on" },
  };

  const keys = Object.keys(table).sort();
  expect(keys).toEqual(PROJECT_SETTINGS.map((setting) => setting.key).sort());

  for (const setting of PROJECT_SETTINGS) {
    const entry = table[setting.key];
    expect(checkSettings({ [setting.key]: entry.good }, known).kind).toBe("success");
    const bad = checkSettings({ [setting.key]: entry.bad }, known);
    expect(bad.kind).toBe("failure");
    if (bad.kind === "failure") {
      expect(bad.reason).toBe("not_permitted");
    }
  }
});

test("PRJ-12: a custom image name has its form", () => {
  for (const value of ["-x", "a b", "A/b", "a".repeat(252)]) {
    const result = checkSettings({ image: value }, known);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("not_permitted");
    }
  }

  for (const value of ["a".repeat(251), "docker.io/espressif/idf:v6.0"]) {
    expect(checkSettings({ image: value }, known).kind).toBe("success");
  }
});

test("PRJ-11: a refusal has the setting, the value and the permitted values", () => {
  const result = checkSettings({ cpus: 2, memoryMb: "4g" }, known);
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("not_permitted");
    expect(result.message).toBe(
      'Memory limit (--memory): "4g" is not permitted. Permitted: An integer of 1024 or more, in MiB.',
    );
  }
});

test("PRJ-9: a name of the allowlist has its form", () => {
  for (const name of ["example.com", "*.example.com", "example.com:443"]) {
    expect(isAllowlistName(name)).toBe(true);
  }
  for (const name of [
    "*",
    "https://example.com",
    "a.*.com",
    "example.com:0",
    "example.com:65536",
  ]) {
    expect(isAllowlistName(name)).toBe(false);
  }
});
