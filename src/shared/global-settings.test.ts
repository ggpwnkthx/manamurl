import { expect, test } from "bun:test";
import { testConfiguration } from "../testing/test-configuration";
import {
  DEFAULT_GLOBAL_SETTINGS,
  type GlobalSettings,
  parseGlobalSettings,
} from "./global-settings";

const DEFAULT_ALLOW = [
  "registry.npmjs.org",
  "pypi.org",
  "files.pythonhosted.org",
  "crates.io",
  "static.crates.io",
  "index.crates.io",
  "proxy.golang.org",
  "sum.golang.org",
];

test("PRJ-22: each setting has a good and a bad value", () => {
  const cases: {
    name: string;
    good: unknown;
    bad: unknown;
    input: (value: unknown) => Record<string, unknown>;
    read: (settings: GlobalSettings) => unknown;
  }[] = [
    {
      name: "baseImage",
      good: "docker.io/library/ubuntu:26.04",
      bad: "a b",
      input: (value) => ({ baseImage: value }),
      read: (settings) => settings.baseImage,
    },
    {
      name: "build.network",
      good: "host",
      bad: "-host",
      input: (value) => ({ build: { network: value } }),
      read: (settings) => settings.build.network,
    },
    {
      name: "build.registry",
      good: "https://registry.example/npm",
      bad: "not an address",
      input: (value) => ({ build: { registry: value } }),
      read: (settings) => settings.build.registry,
    },
    {
      name: "build.caFile",
      good: "/etc/ssl/certs/ca.pem",
      bad: "relative/ca.pem",
      input: (value) => ({ build: { caFile: value } }),
      read: (settings) => settings.build.caFile,
    },
    {
      name: "allow",
      good: ["example.com"],
      bad: 443,
      input: (value) => ({ allow: value }),
      read: (settings) => settings.allow,
    },
    {
      name: "modelCatalog",
      good: "https://models.example/api.json",
      bad: "ftp://models.example/api.json",
      input: (value) => ({ modelCatalog: value }),
      read: (settings) => settings.modelCatalog,
    },
    {
      name: "usageBias",
      good: { prefer: "one" },
      bad: [],
      input: (value) => ({ usageBias: value }),
      read: (settings) => settings.usageBias,
    },
    {
      name: "automaticMoves",
      good: false,
      bad: "true",
      input: (value) => ({ automaticMoves: value }),
      read: (settings) => settings.automaticMoves,
    },
    {
      name: "releaseCheck",
      good: true,
      bad: 1,
      input: (value) => ({ releaseCheck: value }),
      read: (settings) => settings.releaseCheck,
    },
    {
      name: "keptTextDays",
      good: 30,
      bad: 3651,
      input: (value) => ({ keptTextDays: value }),
      read: (settings) => settings.keptTextDays,
    },
    {
      name: "defaultSkillRepos",
      good: false,
      bad: "no",
      input: (value) => ({ defaultSkillRepos: value }),
      read: (settings) => settings.defaultSkillRepos,
    },
  ];

  expect(cases.map((entry) => entry.name)).toEqual([
    "baseImage",
    "build.network",
    "build.registry",
    "build.caFile",
    "allow",
    "modelCatalog",
    "usageBias",
    "automaticMoves",
    "releaseCheck",
    "keptTextDays",
    "defaultSkillRepos",
  ]);

  for (const entry of cases) {
    const good = parseGlobalSettings(JSON.stringify(entry.input(entry.good)));
    expect(good.errors).toEqual([]);
    expect(good.unknownNames).toEqual([]);
    expect(good.settings.found).toBe(true);
    if (good.settings.found) {
      expect(entry.read(good.settings.item)).toEqual(entry.good);
    }

    const bad = parseGlobalSettings(JSON.stringify(entry.input(entry.bad)));
    expect(bad.errors.length).toBe(1);
    expect(bad.errors[0]?.setting).toBe(entry.name);
    expect(bad.settings).toEqual({ found: false });
  }
});

test("PRJ-23: an error has the setting and the cause", () => {
  const allow = parseGlobalSettings(JSON.stringify({ allow: 443 }));
  expect(allow.errors).toEqual([{ setting: "allow", cause: "The value must be a list of names." }]);
  expect(allow.settings).toEqual({ found: false });

  const malformed = parseGlobalSettings('{"allow": [');
  expect(malformed.errors).toEqual([{ setting: "file", cause: "The file is not a JSON object." }]);
  expect(malformed.settings).toEqual({ found: false });
});

test("PRJ-26: an unknown name is told", () => {
  const parsed = parseGlobalSettings(JSON.stringify({ alow: [], build: { x: 1 } }));
  expect(parsed.unknownNames).toEqual(["alow", "build.x"]);
  expect(parsed.errors).toEqual([]);
  expect(parsed.settings.found).toBe(true);
  if (parsed.settings.found) {
    expect(parsed.settings.item.allow).toEqual(DEFAULT_ALLOW);
  }
});

test("IMG-7: a registry with a login is refused in the file", () => {
  const parsed = parseGlobalSettings(
    JSON.stringify({ build: { registry: "https://a:b@registry.example" } }),
  );
  expect(parsed.errors.length).toBe(1);
  expect(parsed.errors[0]?.setting).toBe("build.registry");
  expect(parsed.errors[0]?.cause).not.toContain("a:b");
  expect(parsed.settings).toEqual({ found: false });
});

test("TST-4: the test configuration is a correct settings file", () => {
  const testParsed = parseGlobalSettings(JSON.stringify(testConfiguration));
  expect(testParsed.errors).toEqual([]);
  expect(testParsed.unknownNames).toEqual([]);
  expect(testParsed.settings.found).toBe(true);

  const empty = parseGlobalSettings("{}");
  expect(empty.settings).toEqual({ found: true, item: DEFAULT_GLOBAL_SETTINGS });
});
