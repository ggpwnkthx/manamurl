import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  type AgentMessageRecord,
  agentMessageKind,
  type PublicationRequestRecord,
  publicationRequestKind,
  type QuestionRecord,
  type QueueEntryRecord,
  questionKind,
  queueEntryKind,
  queueStatusKind,
  type ReportRecord,
  reportKind,
} from "../../shared/records/messages";
import type { RecordKind } from "../../shared/records/record-kind";
import { TestClock } from "../../testing/test-clock";
import { moveToPosition } from "../store/changes";
import { openStore, type Store } from "../store/store";
import { appendQueueEntry } from "./queue";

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

test("DAT-9: the records of messages keep their contents", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-message-records-"));
  try {
    const source = {
      kind: "agent" as const,
      workspaceId: "aaaaaaaaaa",
      name: "agent-one",
      via: "link",
    };
    const queueEntry: QueueEntryRecord = {
      workspaceId: "aaaaaaaaaa",
      id: "11111111111111111111111111111111",
      text: "Please check the build.",
      source,
      position: 2,
      at: 3000,
      sendNow: true,
      deliveryId: "22222222222222222222222222222222",
      deliveryStatus: "delivered",
    };
    const queueStatus = { workspaceId: "aaaaaaaaaa", paused: true };
    const agentMessage: AgentMessageRecord = {
      receiverId: "bbbbbbbbbb",
      id: "33333333333333333333333333333333",
      text: { text: "The build finished.", source: "agent" },
      source,
      at: 4000,
      group: "news",
    };
    const question: QuestionRecord = {
      senderId: "cccccccccc",
      id: "44444444444444444444444444444444",
      text: { text: "Should I continue?", source: "agent" },
      receiverId: "dddddddddd",
      at: 5000,
      answer: "Yes, continue.",
      delivered: true,
    };
    const report: ReportRecord = {
      senderId: "eeeeeeeeee",
      number: 3,
      text: { text: "The work is ready.", source: "agent" },
      receiverId: "ffffffffff",
      at: 6000,
      received: true,
    };
    const publicationRequest: PublicationRequestRecord = {
      workspaceId: "aaaaaaaaaa",
      id: "55555555555555555555555555555555",
      commit: "0123456789abcdef0123456789abcdef01234567",
      branch: "feature-branch",
      title: "Add the feature",
      body: "This changes the behaviour.",
      at: 7000,
      decision: "approved",
      by: source,
      reason: "The change is small.",
    };

    const first = await openTestStore(stateDirectory);
    await putRecord(first, queueEntryKind, queueEntry);
    await putRecord(first, queueStatusKind, queueStatus);
    await putRecord(first, agentMessageKind, agentMessage);
    await putRecord(first, questionKind, question);
    await putRecord(first, reportKind, report);
    await putRecord(first, publicationRequestKind, publicationRequest);
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      expect(getRecord(second, queueEntryKind, queueEntry)).toEqual(queueEntry);
      expect(getRecord(second, queueStatusKind, queueStatus)).toEqual(queueStatus);
      expect(getRecord(second, agentMessageKind, agentMessage)).toEqual(agentMessage);
      expect(getRecord(second, questionKind, question)).toEqual(question);
      expect(getRecord(second, reportKind, report)).toEqual(report);
      expect(getRecord(second, publicationRequestKind, publicationRequest)).toEqual(
        publicationRequest,
      );
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-13: new entries get different positions", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-message-queue-"));
  try {
    const store = await openTestStore(stateDirectory);
    try {
      const source = { kind: "person" as const };
      const entry = (workspaceId: string, id: string): Omit<QueueEntryRecord, "position"> => ({
        workspaceId,
        id,
        text: `Message ${id}`,
        source,
        at: 1000,
        sendNow: false,
        deliveryStatus: "queued",
      });
      const results = await Promise.all([
        appendQueueEntry(store, entry("aaaaaaaaaa", "11111111111111111111111111111111")),
        appendQueueEntry(store, entry("aaaaaaaaaa", "22222222222222222222222222222222")),
        appendQueueEntry(store, entry("aaaaaaaaaa", "33333333333333333333333333333333")),
        appendQueueEntry(store, entry("bbbbbbbbbb", "44444444444444444444444444444444")),
      ]);
      const positions = results.map((result) => {
        if (result.kind !== "success") {
          throw new Bug(`append failed: ${result.kind}`);
        }
        return result.value.position;
      });
      expect(positions).toEqual([0, 1, 2, 0]);
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-13: moves at the same time keep different positions", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-message-moves-"));
  try {
    const store = await openTestStore(stateDirectory);
    try {
      const source = { kind: "person" as const };
      const append = async (workspaceId: string, id: string): Promise<QueueEntryRecord> => {
        const result = await appendQueueEntry(store, {
          workspaceId,
          id,
          text: `Message ${id}`,
          source,
          at: 1000,
          sendNow: false,
          deliveryStatus: "queued",
        });
        if (result.kind !== "success") {
          throw new Bug(`append failed: ${result.kind}`);
        }
        return result.value;
      };
      const first = await append("aaaaaaaaaa", "11111111111111111111111111111111");
      const second = await append("aaaaaaaaaa", "22222222222222222222222222222222");
      const third = await append("aaaaaaaaaa", "33333333333333333333333333333333");
      const other = await append("bbbbbbbbbb", "44444444444444444444444444444444");

      const moved = await Promise.all([
        moveToPosition(
          store,
          queueEntryKind,
          (value) => value.workspaceId === "aaaaaaaaaa",
          queueEntryKind.key(first),
          2,
        ),
        moveToPosition(
          store,
          queueEntryKind,
          (value) => value.workspaceId === "aaaaaaaaaa",
          queueEntryKind.key(third),
          0,
        ),
      ]);
      for (const result of moved) {
        expect(result.kind).toBe("success");
      }
      const workspaceEntries = store
        .list(queueEntryKind)
        .map((record) => record.value)
        .filter((value) => value.workspaceId === "aaaaaaaaaa")
        .sort((left, right) => left.position - right.position);
      expect(workspaceEntries.map((value) => value.position)).toEqual([0, 1, 2]);
      expect(workspaceEntries.map((value) => value.id).sort()).toEqual(
        [first.id, second.id, third.id].sort(),
      );
      expect(getRecord(store, queueEntryKind, other)).toEqual(other);
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
