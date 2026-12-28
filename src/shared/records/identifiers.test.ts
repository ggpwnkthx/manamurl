import { expect, test } from "bun:test";
import type { z } from "zod";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { systemIdSource } from "../id-source";
import {
  BranchName,
  DiscoveryId,
  HarnessId,
  HostId,
  HostName,
  LibrarySkillName,
  LongId,
  newLongId,
  newOperationId,
  OperationId,
  ProjectName,
  ProviderId,
  PublicSkillName,
  ShortId,
  TaskName,
  WorkspaceName,
} from "./identifiers";

type SchemaCase = {
  readonly name: string;
  readonly schema: z.ZodType<string>;
  readonly limits: readonly string[];
  readonly above: string;
  readonly bad: readonly string[];
};

const CASES: readonly SchemaCase[] = [
  {
    name: "ShortId",
    schema: ShortId,
    limits: ["0123456789"],
    above: "01234567890",
    bad: ["012345678g"],
  },
  {
    name: "HostId",
    schema: HostId,
    limits: ["local", "abcdef0123"],
    above: "abcdef01234",
    bad: ["abcdef012g"],
  },
  {
    name: "DiscoveryId",
    schema: DiscoveryId,
    limits: ["abc123", "a".repeat(32)],
    above: "a".repeat(33),
    bad: ["ABC123"],
  },
  {
    name: "LongId",
    schema: LongId,
    limits: ["0123456789abcdef0123456789abcdef"],
    above: "0123456789abcdef0123456789abcdef0",
    bad: ["0123456789abcdef0123456789abcdeg"],
  },
  {
    name: "OperationId",
    schema: OperationId,
    limits: ["abcdef0123456789abcdef0123456789"],
    above: "abcdef0123456789abcdef01234567890",
    bad: ["abcdef0123456789abcdef012345678G"],
  },
  {
    name: "WorkspaceName",
    schema: WorkspaceName,
    limits: ["a", "a".repeat(40)],
    above: "a".repeat(41),
    bad: ["a--b", "-a", "A"],
  },
  {
    name: "TaskName",
    schema: TaskName,
    limits: ["b", "b".repeat(40)],
    above: "b".repeat(41),
    bad: ["b--c", "-b", "B"],
  },
  {
    name: "ProjectName",
    schema: ProjectName,
    limits: ["Project", "p".repeat(100)],
    above: "p".repeat(101),
    bad: ["a\u0007b"],
  },
  {
    name: "HostName",
    schema: HostName,
    limits: ["Host", "h".repeat(100)],
    above: "h".repeat(101),
    bad: ["a\nb"],
  },
  {
    name: "LibrarySkillName",
    schema: LibrarySkillName,
    limits: ["a", "a".repeat(64)],
    above: "a".repeat(65),
    bad: ["-a", "A"],
  },
  {
    name: "PublicSkillName",
    schema: PublicSkillName,
    limits: ["a/b/c", `${"a".repeat(508)}/b/c`],
    above: `${"a".repeat(509)}/b/c`,
    bad: ["owner/repo/na me", "owner/repo/name/extra"],
  },
  {
    name: "HarnessId",
    schema: HarnessId,
    limits: ["h", "h".repeat(31)],
    above: "h".repeat(32),
    bad: ["-h", "H"],
  },
  {
    name: "ProviderId",
    schema: ProviderId,
    limits: ["p", "p".repeat(31)],
    above: "p".repeat(32),
    bad: ["-p", "P"],
  },
  {
    name: "BranchName",
    schema: BranchName,
    limits: ["branch", "a".repeat(201)],
    above: "a".repeat(202),
    bad: ["a\nb"],
  },
];

test("DAT-1: each form accepts its limit values", () => {
  for (const entry of CASES) {
    for (const value of entry.limits) {
      const result = entry.schema.safeParse(value);
      expect(`${entry.name}: ${String(result.success)}`).toBe(`${entry.name}: true`);
    }
  }
});

test("DAT-1: each form refuses one above the limit and a bad character", () => {
  for (const entry of CASES) {
    const above = entry.schema.safeParse(entry.above);
    expect(`${entry.name} above: ${String(above.success)}`).toBe(`${entry.name} above: false`);
    for (const bad of entry.bad) {
      const result = entry.schema.safeParse(bad);
      expect(`${entry.name} bad: ${String(result.success)}`).toBe(`${entry.name} bad: false`);
    }
  }

  const message =
    "workspace name: 1 to 40 of a-z, 0-9 and -, no hyphen at an end, no two hyphens together";
  for (const value of ["a--b", "-a", "A"]) {
    const result = WorkspaceName.safeParse(value);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe(message);
    }
  }
});

test("DAT-39: 10000 identifiers have the form and differ", () => {
  const values = new Set<string>();
  const clock = new TestClock(1000);
  for (let index = 0; index < 5000; index++) {
    const long = newLongId(systemIdSource);
    expect(LongId.safeParse(long).success).toBe(true);
    values.add(long);
  }
  for (let index = 0; index < 5000; index++) {
    const operation = newOperationId(systemIdSource, clock);
    expect(LongId.safeParse(operation).success).toBe(true);
    values.add(operation);
  }
  expect(values.size).toBe(10000);
});

test("DAT-39: the random digits come from the identifier source", () => {
  const first = newOperationId(new SequenceIdSource(), new TestClock(1000));
  expect(first.startsWith("0000000003e8")).toBe(true);
  const second = newOperationId(new SequenceIdSource(), new TestClock(1000));
  expect(second).toBe(first);
});
