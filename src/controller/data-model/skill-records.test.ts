import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  type AssessmentRecord,
  assessmentKind,
  type GivenSkillRecord,
  givenSkillKind,
  keptSkillKind,
  type LibrarySkillRecord,
  librarySkillKind,
  type SkillDecisionRecord,
  skillDecisionKind,
  skillRepositoryKind,
} from "../../shared/records/skills";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";

async function openTestStore(stateDirectory: string): Promise<Store> {
  const result = await openStore({
    stateDirectory,
    kinds: ALL_RECORD_KINDS,
    clock: new TestClock(1000),
  });
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
      throw new Bug(`open failed: ${result.reason} ${result.message}`);
    case "unknown":
      throw new Bug(`open unknown: ${result.message}`);
    default:
      return assertNever(result);
  }
}

test("DAT-9: the records of skills keep their contents", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-skill-records-"));
  try {
    const librarySkill: LibrarySkillRecord = {
      name: "skill-one",
      description: { text: "# Skill one", source: "skill" },
      source: "https://example.test/skills/skill-one",
      revision: "r1",
      projects: ["aaaaaaaaaa", "bbbbbbbbbb"],
      files: [
        { path: "SKILL.md", content: "# Skill one", executable: false },
        { path: "run.sh", content: "echo skill-one", executable: true },
      ],
    };
    const skillRepository = {
      address: "https://example.test/repository.git",
      commit: "0123456789abcdef0123456789abcdef01234567",
      projects: "all" as const,
    };
    const keptSkill = {
      revision: "r1",
      files: [
        { path: "SKILL.md", content: "# Kept skill", executable: false },
        { path: "tool.sh", content: "echo kept", executable: true },
      ],
    };
    const skillDecision: SkillDecisionRecord = {
      projectId: "aaaaaaaaaa",
      revision: "r1",
      approved: true,
      by: {
        kind: "person",
        workspaceId: "aaaaaaaaaa",
        name: "person-one",
        via: "command-line",
      },
      at: 1_700_000_000_101,
      reason: "the skill meets the rules",
    };
    const givenSkill: GivenSkillRecord = {
      workspaceId: "aaaaaaaaaa",
      name: "skill-one",
      revision: "r1",
      by: {
        kind: "agent",
        workspaceId: "aaaaaaaaaa",
        name: "agent-one",
        via: "harness",
      },
    };
    const assessment: AssessmentRecord = {
      revision: "r1",
      harness: "harness-one",
      model: "model-one",
      at: 1_700_000_000_202,
      result: "passed",
      findings: ["first finding", "second finding"],
      progress: "halfway",
    };

    const first = await openTestStore(stateDirectory);
    expect((await first.put(librarySkillKind, librarySkill)).kind).toBe("success");
    expect((await first.put(skillRepositoryKind, skillRepository)).kind).toBe("success");
    expect((await first.put(keptSkillKind, keptSkill)).kind).toBe("success");
    expect((await first.put(skillDecisionKind, skillDecision)).kind).toBe("success");
    expect((await first.put(givenSkillKind, givenSkill)).kind).toBe("success");
    expect((await first.put(assessmentKind, assessment)).kind).toBe("success");
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      expect(second.get(librarySkillKind, librarySkillKind.key(librarySkill))).toEqual({
        found: true,
        item: librarySkill,
      });
      expect(second.get(skillRepositoryKind, skillRepositoryKind.key(skillRepository))).toEqual({
        found: true,
        item: skillRepository,
      });
      expect(second.get(keptSkillKind, keptSkillKind.key(keptSkill))).toEqual({
        found: true,
        item: keptSkill,
      });
      expect(second.get(skillDecisionKind, skillDecisionKind.key(skillDecision))).toEqual({
        found: true,
        item: skillDecision,
      });
      expect(second.get(givenSkillKind, givenSkillKind.key(givenSkill))).toEqual({
        found: true,
        item: givenSkill,
      });
      expect(second.get(assessmentKind, assessmentKind.key(assessment))).toEqual({
        found: true,
        item: assessment,
      });
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-16: an approval belongs to one project", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-skill-decision-"));
  try {
    const decision: SkillDecisionRecord = {
      projectId: "aaaaaaaaaa",
      revision: "r1",
      approved: true,
      by: { kind: "person", name: "person-one" },
      at: 1_700_000_000_303,
    };

    const first = await openTestStore(stateDirectory);
    expect((await first.put(skillDecisionKind, decision)).kind).toBe("success");
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      expect(second.get(skillDecisionKind, ["bbbbbbbbbb", "r1"])).toEqual({ found: false });
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-16: an assessment belongs to one content revision", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-skill-assessment-"));
  try {
    const assessment: AssessmentRecord = {
      revision: "r1",
      harness: "harness-one",
      model: "model-one",
      at: 1_700_000_000_404,
      findings: [],
    };

    const first = await openTestStore(stateDirectory);
    expect((await first.put(assessmentKind, assessment)).kind).toBe("success");
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      expect(second.get(assessmentKind, ["r2"])).toEqual({ found: false });
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
