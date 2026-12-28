import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  type DevicePermissionRecord,
  devicePermissionKind,
  type ForwardRecord,
  forwardKind,
  type PreviewRecord,
  previewKind,
} from "../../shared/records/connections";
import { type CredentialCopyRecord, credentialCopyKind } from "../../shared/records/credentials";
import {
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
import {
  type AgentMessageRecord,
  agentMessageKind,
  type PublicationRequestRecord,
  publicationRequestKind,
  type QuestionRecord,
  type QueueEntryRecord,
  type QueueStatusRecord,
  questionKind,
  queueEntryKind,
  queueStatusKind,
  type ReportRecord,
  reportKind,
} from "../../shared/records/messages";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import type { RecordKind } from "../../shared/records/record-kind";
import {
  type AgentRunRecord,
  agentRunKind,
  type FailedStartRecord,
  failedStartKind,
  type RemovalRecord,
  removalKind,
} from "../../shared/records/runs";
import { type GivenSkillRecord, givenSkillKind } from "../../shared/records/skills";
import {
  type AttemptRecord,
  attemptKind,
  type TaskEventRecord,
  type TaskRecord,
  taskEventKind,
  taskKind,
} from "../../shared/records/tasks";
import { TestClock } from "../../testing/test-clock";
import type { StoreFaults } from "../store/faults";
import { openStore, type Store } from "../store/store";
import { removeWorkspaceRecords, workspaceRecordKeys } from "./remove";

const WORKSPACE_A = "aaaaaaaaaa";
const WORKSPACE_B = "bbbbbbbbbb";
const PROJECT_ID = "cccccccccc";
const TASK_ID = "dddddddddd";
const HOST_ID = "eeeeeeeeee";
const DEVICE_ID = "ffffffffff";
const LONG_ID_ONE = "11111111111111111111111111111111";
const LONG_ID_TWO = "22222222222222222222222222222222";
const LONG_ID_THREE = "33333333333333333333333333333333";
const LONG_ID_FOUR = "44444444444444444444444444444444";

const workspaceRecord: WorkspaceRecord = {
  id: WORKSPACE_A,
  name: "workspace-a",
  projectId: PROJECT_ID,
  hostId: HOST_ID,
  state: "running",
  role: "independent",
  agentStartMark: "none",
  branch: "main",
  baseCommit: "abc123",
  startSettings: {},
  archived: false,
  pinned: false,
};

const queueEntry: QueueEntryRecord = {
  workspaceId: WORKSPACE_A,
  id: LONG_ID_ONE,
  text: "the queued message",
  source: { kind: "person" },
  position: 0,
  at: 1_001,
  sendNow: false,
  deliveryStatus: "waiting",
};

const queueStatus: QueueStatusRecord = {
  workspaceId: WORKSPACE_A,
  paused: true,
};

const agentMessage: AgentMessageRecord = {
  receiverId: WORKSPACE_A,
  id: LONG_ID_TWO,
  text: { text: "a message for the workspace", source: "agent" },
  source: { kind: "agent", workspaceId: WORKSPACE_A },
  at: 1_002,
};

const question: QuestionRecord = {
  senderId: WORKSPACE_A,
  id: LONG_ID_THREE,
  text: { text: "an open question", source: "agent" },
  receiverId: "1212121212",
  at: 1_003,
  delivered: false,
};

const publicationRequest: PublicationRequestRecord = {
  workspaceId: WORKSPACE_A,
  id: LONG_ID_FOUR,
  commit: "0123456789abcdef0123456789abcdef01234567",
  branch: "feature-one",
  title: "a publication request",
  body: "the body of the publication request",
  at: 1_004,
};

const reviewNoteA: ReviewNoteRecord = {
  workspaceId: WORKSPACE_A,
  id: "5555555555",
  file: "src/example.ts",
  line: 1,
  version: "version-one",
  lineText: "const value = 1;",
  text: "the review note of workspace A",
  deliveryStatus: "sent",
};

const reviewNoteB: ReviewNoteRecord = {
  workspaceId: WORKSPACE_B,
  id: "9999999999",
  file: "src/other.ts",
  line: 2,
  version: "version-two",
  lineText: "const value = 2;",
  text: "the review note of workspace B",
  deliveryStatus: "sent",
};

const testRun: TestRunRecord = {
  workspaceId: WORKSPACE_A,
  id: "6666666666",
  command: "bun run test",
  commit: "0123456789abcdef0123456789abcdef01234567",
  uncommitted: false,
  state: "passed",
  startedAt: 1_005,
  endedAt: 1_006,
  failedTests: [],
  output: "all tests passed",
};

const forward: ForwardRecord = {
  workspaceId: WORKSPACE_A,
  port: 3000,
  localPort: 4000,
  closedByPerson: false,
};

const preview: PreviewRecord = {
  workspaceId: WORKSPACE_A,
  port: 3001,
  address: "https://preview.example.test",
};

const givenSkill: GivenSkillRecord = {
  workspaceId: WORKSPACE_A,
  name: "skill-one",
  revision: "revision-one",
  by: { kind: "person" },
};

const devicePermission: DevicePermissionRecord = {
  device: DEVICE_ID,
  scope: "workspace",
  scopeId: WORKSPACE_A,
  decision: "allow",
  suspended: false,
};

const seenMark: SeenMarkRecord = {
  workspaceId: WORKSPACE_A,
  turn: 5,
  at: 1_007,
};

const credentialCopy: CredentialCopyRecord = {
  credential: "login-one",
  workspaceId: WORKSPACE_A,
  hostId: HOST_ID,
  revision: 1,
  at: 1_008,
};

const attempt: AttemptRecord = {
  projectId: PROJECT_ID,
  taskId: TASK_ID,
  number: 1,
  hostId: HOST_ID,
  harness: "harness-one",
  skills: [],
  workspaceId: WORKSPACE_A,
};

const taskEvent: TaskEventRecord = {
  projectId: PROJECT_ID,
  taskId: TASK_ID,
  number: 1,
  at: 1_009,
  by: { kind: "automatic" },
  type: "status_changed",
  testException: false,
};

const failedStart: FailedStartRecord = {
  workspaceId: WORKSPACE_A,
  at: 1_010,
  explanation: "the start failed",
};

const keptText: KeptTextRecord = {
  workspaceId: WORKSPACE_A,
  number: 1,
  author: "author-one",
  type: "message",
  at: 1_011,
  text: "the kept text",
  olderAbsent: false,
};

const ownWords: OwnWordsRecord = {
  workspaceId: WORKSPACE_A,
  turn: 1,
  text: "the own words of the agent",
  at: 1_012,
};

const agentRun: AgentRunRecord = {
  workspaceId: WORKSPACE_A,
  runId: "7777777777",
  harness: "harness-one",
  harnessVersion: "1.0.0",
  startedAt: 1_013,
};

const report: ReportRecord = {
  senderId: WORKSPACE_A,
  number: 1,
  text: { text: "the report of the workspace", source: "agent" },
  receiverId: "1212121212",
  at: 1_014,
  received: false,
};

async function requireStore(
  directory: string,
  clock: TestClock,
  faults?: StoreFaults,
): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock,
    ...(faults === undefined ? {} : { faults }),
  });
  if (opened.kind !== "success") {
    throw new Bug(`the store did not open: ${opened.kind}`);
  }
  return opened.value;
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

async function seedWorkspaceRecords(store: Store): Promise<void> {
  await putRecord(store, workspaceKind, workspaceRecord);
  await putRecord(store, queueEntryKind, queueEntry);
  await putRecord(store, queueStatusKind, queueStatus);
  await putRecord(store, agentMessageKind, agentMessage);
  await putRecord(store, questionKind, question);
  await putRecord(store, publicationRequestKind, publicationRequest);
  await putRecord(store, reviewNoteKind, reviewNoteA);
  await putRecord(store, reviewNoteKind, reviewNoteB);
  await putRecord(store, testRunKind, testRun);
  await putRecord(store, forwardKind, forward);
  await putRecord(store, previewKind, preview);
  await putRecord(store, givenSkillKind, givenSkill);
  await putRecord(store, devicePermissionKind, devicePermission);
  await putRecord(store, seenMarkKind, seenMark);
  await putRecord(store, credentialCopyKind, credentialCopy);
  await putRecord(store, attemptKind, attempt);
  await putRecord(store, taskEventKind, taskEvent);
  await putRecord(store, failedStartKind, failedStart);
  await putRecord(store, keptTextKind, keptText);
  await putRecord(store, ownWordsKind, ownWords);
  await putRecord(store, agentRunKind, agentRun);
  await putRecord(store, reportKind, report);
}

function expectStored<T>(store: Store, kind: RecordKind<T>, value: T): void {
  expect(store.get(kind, kind.key(value))).toEqual({ found: true, item: value });
}

function expectAllSeedRecords(store: Store): void {
  expectStored(store, workspaceKind, workspaceRecord);
  expectStored(store, queueEntryKind, queueEntry);
  expectStored(store, queueStatusKind, queueStatus);
  expectStored(store, agentMessageKind, agentMessage);
  expectStored(store, questionKind, question);
  expectStored(store, publicationRequestKind, publicationRequest);
  expectStored(store, reviewNoteKind, reviewNoteA);
  expectStored(store, reviewNoteKind, reviewNoteB);
  expectStored(store, testRunKind, testRun);
  expectStored(store, forwardKind, forward);
  expectStored(store, previewKind, preview);
  expectStored(store, givenSkillKind, givenSkill);
  expectStored(store, devicePermissionKind, devicePermission);
  expectStored(store, seenMarkKind, seenMark);
  expectStored(store, credentialCopyKind, credentialCopy);
  expectStored(store, attemptKind, attempt);
  expectStored(store, taskEventKind, taskEvent);
  expectStored(store, failedStartKind, failedStart);
  expectStored(store, keptTextKind, keptText);
  expectStored(store, ownWordsKind, ownWords);
  expectStored(store, agentRunKind, agentRun);
  expectStored(store, reportKind, report);
}

function removalOf(id: string, name: string, overrides?: Partial<RemovalRecord>): RemovalRecord {
  return {
    id,
    name,
    projectId: PROJECT_ID,
    hostId: HOST_ID,
    state: "removing",
    by: { kind: "person" },
    at: 2_000,
    omitted: [],
    lossConfirmed: false,
    hostLost: false,
    ...overrides,
  };
}

test("DAT-30: the removal of a workspace deletes and keeps its records", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-remove-records-"));
  const clock = new TestClock(1_000);
  try {
    const store = await requireStore(directory, clock);
    await seedWorkspaceRecords(store);
    expect(workspaceRecordKeys(store, WORKSPACE_A).length).toBe(14);

    const removed = await removeWorkspaceRecords(store, removalOf(WORKSPACE_A, "workspace-a"));
    expect(removed.kind).toBe("success");

    expect(store.list(workspaceKind)).toEqual([]);
    expect(store.list(queueEntryKind)).toEqual([]);
    expect(store.list(queueStatusKind)).toEqual([]);
    expect(store.list(agentMessageKind)).toEqual([]);
    expect(store.list(questionKind)).toEqual([]);
    expect(store.list(publicationRequestKind)).toEqual([]);
    expect(store.list(reviewNoteKind).map((record) => record.value)).toEqual([reviewNoteB]);
    expect(store.list(testRunKind)).toEqual([]);
    expect(store.list(forwardKind)).toEqual([]);
    expect(store.list(previewKind)).toEqual([]);
    expect(store.list(givenSkillKind)).toEqual([]);
    expect(store.list(devicePermissionKind)).toEqual([]);
    expect(store.list(seenMarkKind)).toEqual([]);
    expect(store.list(credentialCopyKind)).toEqual([]);

    expectStored(store, attemptKind, attempt);
    expectStored(store, taskEventKind, taskEvent);
    expectStored(store, failedStartKind, failedStart);
    expectStored(store, keptTextKind, keptText);
    expectStored(store, ownWordsKind, ownWords);
    expectStored(store, agentRunKind, agentRun);
    expectStored(store, reportKind, report);
    expectStored(store, reviewNoteKind, reviewNoteB);
    await store.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("DAT-30: a refused write removes nothing", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-remove-records-"));
  try {
    const seeded = await requireStore(directory, new TestClock(1_000));
    await seedWorkspaceRecords(seeded);
    await seeded.close();

    const failing = await requireStore(directory, new TestClock(1_000), { failAtWrite: 2 });
    const removed = await removeWorkspaceRecords(failing, removalOf(WORKSPACE_A, "workspace-a"));
    expect(removed.kind).toBe("failure");
    if (removed.kind !== "failure") {
      throw new Bug("the removal did not fail");
    }
    expect(removed.reason).toBe("not_writable");
    expectAllSeedRecords(failing);
    await failing.close();

    const reopened = await requireStore(directory, new TestClock(1_000));
    expectAllSeedRecords(reopened);
    await reopened.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("DAT-19: the history of a task leads to the removal record", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-remove-records-"));
  const clock = new TestClock(1_000);
  try {
    const store = await requireStore(directory, clock);
    const task: TaskRecord = {
      projectId: PROJECT_ID,
      id: TASK_ID,
      name: "the-task",
      prompt: "Do the task",
      status: "running",
      position: 0,
      dependencies: [],
      reasons: [],
      currentAttempt: 1,
    };
    const attemptOfTask = {
      projectId: PROJECT_ID,
      taskId: TASK_ID,
      number: 1,
      hostId: HOST_ID,
      harness: "harness-one",
      skills: [],
      workspaceId: WORKSPACE_A,
    } satisfies AttemptRecord;
    await putRecord(store, workspaceKind, workspaceRecord);
    await putRecord(store, taskKind, task);
    await putRecord(store, attemptKind, attemptOfTask);

    const removal = removalOf(WORKSPACE_A, "workspace-a", {
      taskId: TASK_ID,
      saved: `refs/manamurl/${WORKSPACE_A}/`,
    });
    const removed = await removeWorkspaceRecords(store, removal);
    expect(removed.kind).toBe("success");

    const attemptHistory = store.get(attemptKind, attemptKind.key(attemptOfTask));
    expect(attemptHistory).toEqual({ found: true, item: attemptOfTask });
    const linked = store.get(removalKind, [attemptOfTask.workspaceId]);
    expect(linked).toEqual({ found: true, item: removal });
    await store.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("DAT-37: a removal record stays for two years", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-remove-records-"));
  const clock = new TestClock(10_000);
  try {
    const store = await requireStore(directory, clock);
    await putRecord(store, workspaceKind, workspaceRecord);
    const removal = removalOf(WORKSPACE_A, "workspace-a", {
      at: 20_000,
      saved: `refs/manamurl/${WORKSPACE_A}/`,
    });
    const removed = await removeWorkspaceRecords(store, removal);
    expect(removed.kind).toBe("success");

    clock.advance(2 * 365 * 86_400_000);
    await store.close();

    const reopened = await requireStore(directory, clock);
    expect(reopened.list(removalKind).map((record) => record.value)).toEqual([removal]);
    await reopened.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
