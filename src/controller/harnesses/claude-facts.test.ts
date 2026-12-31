import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { claudeFact, claudeFacts, claudeFactsSchema } from "./claude-facts";

const FACT_NAMES = [
  "npm",
  "bin",
  "args",
  "resume",
  "modelFlag",
  "answerArgs",
  "permissionArgs",
  "skills",
  "memory",
  "settings",
  "credentials",
  "transcripts",
  "keyVariable",
  "accountVariable",
  "baseUrlVariable",
  "noUpdateEnv",
  "noPermissionQuestionSetting",
  "domains",
  "endOfOptions",
  "firstStartFile",
];

type MutableFacts = {
  version: string;
  readAt: string;
  values: Record<string, { value: unknown; source?: string }>;
};

function copyFacts(): MutableFacts {
  const text = readFileSync(new URL("./claude-facts.json", import.meta.url), "utf8");
  return JSON.parse(text) as MutableFacts;
}

test("the facts name one exact version and a source for each value", () => {
  expect(claudeFacts.version).toMatch(/^\d+\.\d+\.\d+$/);
  expect(Object.keys(claudeFacts.values).sort()).toEqual([...FACT_NAMES].sort());
  expect(claudeFact("bin", z.string())).toBe("claude");
});

test("a fact without a source is refused", () => {
  const missingSource = copyFacts();
  const binFact = missingSource.values["bin"];
  expect(binFact).toBeDefined();
  if (binFact !== undefined) {
    delete binFact.source;
  }
  expect(claudeFactsSchema.safeParse(missingSource).success).toBe(false);

  const badSource = copyFacts();
  const memoryFact = badSource.values["memory"];
  expect(memoryFact).toBeDefined();
  if (memoryFact !== undefined) {
    memoryFact.source = "memory";
  }
  expect(claudeFactsSchema.safeParse(badSource).success).toBe(false);
});
