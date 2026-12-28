import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  type ActivityEventRecord,
  activityEventKind,
  type KeptTextRecord,
  keptTextKind,
  type OwnWordsRecord,
  ownWordsKind,
  type ReviewNoteRecord,
  reviewNoteKind,
  type SeenMarkRecord,
  seenMarkKind,
  type TestRunRecord,
  testRunKind,
} from "../../shared/records/kept";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";

async function requireStore(directory: string, clock: TestClock): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock,
  });
  if (opened.kind !== "success") {
    throw new Bug(`the store did not open: ${opened.kind}`);
  }
  return opened.value;
}

test("DAT-9: the records of the search, the notes and the test runs keep their contents", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-kept-records-"));
  const clock = new TestClock(1_000);
  try {
    const keptText: KeptTextRecord = {
      workspaceId: "aaaaaaaaaa",
      number: 11,
      author: "author-one",
      type: "message-type",
      at: 101,
      text: "the first kept text",
      olderAbsent: true,
    };
    const ownWords: OwnWordsRecord = {
      workspaceId: "aaaaaaaaaa",
      turn: 12,
      text: "the own words of the agent",
      at: 202,
    };
    const activityEvent: ActivityEventRecord = {
      workspaceId: "aaaaaaaaaa",
      number: 13,
      type: "activity-type",
      at: 303,
      by: { kind: "agent", workspaceId: "aaaaaaaaaa", name: "the agent", via: "harness" },
      data: { detail: "an activity detail", count: 4 },
    };
    const seenMark: SeenMarkRecord = {
      workspaceId: "aaaaaaaaaa",
      turn: 14,
      at: 404,
    };
    const reviewNote: ReviewNoteRecord = {
      workspaceId: "aaaaaaaaaa",
      id: "bbbbbbbbbb",
      file: "src/example.ts",
      line: 15,
      version: "version-one",
      lineText: "const value = 1;",
      text: "the review note text",
      deliveryStatus: "delivery-status-one",
    };
    const testRun: TestRunRecord = {
      workspaceId: "aaaaaaaaaa",
      id: "cccccccccc",
      command: "bun run test",
      commit: "0123456789abcdef0123456789abcdef01234567",
      uncommitted: true,
      state: "state-one",
      startedAt: 505,
      endedAt: 606,
      failedTests: ["first failed test", "second failed test"],
      output: "the output of the test run",
    };

    const store = await requireStore(directory, clock);
    for (const [kind, value] of [
      [keptTextKind, keptText],
      [ownWordsKind, ownWords],
      [activityEventKind, activityEvent],
      [seenMarkKind, seenMark],
      [reviewNoteKind, reviewNote],
      [testRunKind, testRun],
    ] as const) {
      expect((await store.put(kind, value)).kind).toBe("success");
    }
    await store.close();

    const reopened = await requireStore(directory, new TestClock(2_000));
    expect(reopened.get(keptTextKind, [keptText.workspaceId, String(keptText.number)])).toEqual({
      found: true,
      item: keptText,
    });
    expect(reopened.get(ownWordsKind, [ownWords.workspaceId, String(ownWords.turn)])).toEqual({
      found: true,
      item: ownWords,
    });
    expect(
      reopened.get(activityEventKind, [activityEvent.workspaceId, String(activityEvent.number)]),
    ).toEqual({ found: true, item: activityEvent });
    expect(reopened.get(seenMarkKind, [seenMark.workspaceId])).toEqual({
      found: true,
      item: seenMark,
    });
    expect(reopened.get(reviewNoteKind, [reviewNote.workspaceId, reviewNote.id])).toEqual({
      found: true,
      item: reviewNote,
    });
    expect(reopened.get(testRunKind, [testRun.workspaceId, testRun.id])).toEqual({
      found: true,
      item: testRun,
    });
    await reopened.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("DAT-9: a kept text refers to nothing", () => {
  const keptText: KeptTextRecord = {
    workspaceId: "aaaaaaaaaa",
    number: 1,
    author: "author-one",
    type: "message-type",
    at: 101,
    text: "the kept text",
    olderAbsent: false,
  };
  const ownWords: OwnWordsRecord = {
    workspaceId: "aaaaaaaaaa",
    turn: 2,
    text: "the own words",
    at: 202,
  };
  const reviewNote: ReviewNoteRecord = {
    workspaceId: "aaaaaaaaaa",
    id: "bbbbbbbbbb",
    file: "src/example.ts",
    line: 3,
    version: "version-one",
    lineText: "const value = 1;",
    text: "the review note text",
    deliveryStatus: "delivery-status-one",
  };

  expect(keptTextKind.refs(keptText)).toEqual([]);
  expect(ownWordsKind.refs(ownWords)).toEqual([]);
  expect(reviewNoteKind.refs(reviewNote)).toEqual([{ kind: "workspace", parts: ["aaaaaaaaaa"] }]);
});
