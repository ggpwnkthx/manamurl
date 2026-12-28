import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import { success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type ReviewNoteRecord, reviewNoteKind } from "../../shared/records/kept";
import { type ReportRecord, reportKind } from "../../shared/records/messages";
import type { RecordKind } from "../../shared/records/record-kind";
import { type LibrarySkillRecord, librarySkillKind } from "../../shared/records/skills";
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

async function putRecord<T>(store: Store, kind: RecordKind<T>, value: T): Promise<void> {
  const result = await store.put(kind, value);
  switch (result.kind) {
    case "success":
      return;
    case "failure":
      throw new Bug(`put failed: ${result.reason} ${result.message}`);
    case "unknown":
      throw new Bug(`put unknown: ${result.message}`);
    default:
      return assertNever(result);
  }
}

function getRecord<T>(store: Store, kind: RecordKind<T>, value: T): T {
  const result = store.get(kind, kind.key(value));
  if (!result.found) {
    throw new Bug(`record ${kind.name} is absent`);
  }
  return result.item;
}

test("DAT-14: a text from outside is stored with its source", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-sourced-text-"));
  try {
    const report: ReportRecord = {
      senderId: "aaaaaaaaaa",
      number: 1,
      text: { text: "$(touch /tmp/x)", source: "agent" },
      receiverId: "bbbbbbbbbb",
      at: 1000,
      received: false,
    };
    const librarySkill: LibrarySkillRecord = {
      name: "skill-one",
      description: { text: "$(touch /tmp/x)", source: "skill" },
      source: "https://example.test/skills/skill-one",
      revision: "r1",
      projects: "all",
      files: [{ path: "SKILL.md", content: "# Skill one", executable: false }],
    };

    const first = await openTestStore(stateDirectory);
    await putRecord(first, reportKind, report);
    await putRecord(first, librarySkillKind, librarySkill);
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      expect(getRecord(second, reportKind, report).text).toEqual({
        text: "$(touch /tmp/x)",
        source: "agent",
      });
      expect(getRecord(second, librarySkillKind, librarySkill).description).toEqual({
        text: "$(touch /tmp/x)",
        source: "skill",
      });
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-15: each change and deletion gives a new revision to that record only", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-record-revisions-"));
  try {
    const store = await openTestStore(stateDirectory);
    try {
      const first: ReviewNoteRecord = {
        workspaceId: "aaaaaaaaaa",
        id: "1111111111",
        file: "src/app.ts",
        line: 4,
        version: "v1",
        lineText: "const value = 1;",
        text: "Please check this line.",
        deliveryStatus: "queued",
      };
      const second: ReviewNoteRecord = {
        workspaceId: "aaaaaaaaaa",
        id: "2222222222",
        file: "src/other.ts",
        line: 8,
        version: "v1",
        lineText: "const other = 2;",
        text: "This line is fine.",
        deliveryStatus: "queued",
      };
      await putRecord(store, reviewNoteKind, first);
      await putRecord(store, reviewNoteKind, second);

      const before = store.list(reviewNoteKind);
      const firstBefore = before.find((record) => record.value.id === first.id);
      const secondBefore = before.find((record) => record.value.id === second.id);
      if (firstBefore === undefined || secondBefore === undefined) {
        throw new Bug("a review note is absent from the list");
      }

      const changed = await store.transact((tx) => {
        tx.put(reviewNoteKind, { ...first, text: "Please check this line again." });
        return success(true);
      });
      if (changed.kind !== "success") {
        throw new Bug(`change failed: ${changed.kind}`);
      }
      const changedChange = changed.value.changes[0];
      if (changedChange === undefined) {
        throw new Bug("the change gave no change entry");
      }
      expect(changedChange.revision).toBeGreaterThan(firstBefore.revision);

      const deleted = await store.transact((tx) => {
        tx.delete({ kind: reviewNoteKind.name, parts: reviewNoteKind.key(first) });
        return success(true);
      });
      if (deleted.kind !== "success") {
        throw new Bug(`delete failed: ${deleted.kind}`);
      }
      const deletedChange = deleted.value.changes[0];
      if (deletedChange === undefined) {
        throw new Bug("the deletion gave no change entry");
      }
      expect(deletedChange.revision).toBeGreaterThan(changedChange.revision);
      expect(deletedChange.deleted).toBe(true);

      const after = store.list(reviewNoteKind);
      expect(after.length).toBe(1);
      expect(after[0]?.value.id).toBe(second.id);
      expect(after[0]?.revision).toBe(secondBefore.revision);
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
