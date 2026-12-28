import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import type { RecordKind } from "../../shared/records/record-kind";
import {
  type AgentRunRecord,
  type AuditResultRecord,
  agentRunKind,
  auditResultKind,
  type FailedStartRecord,
  failedStartKind,
  type RemovalRecord,
  removalKind,
} from "../../shared/records/runs";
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

const agentRun: AgentRunRecord = {
  workspaceId: "aaaaaaaaaa",
  runId: "bbbbbbbbbb",
  harness: "claude-code",
  harnessVersion: "1.2.3",
  model: "test-model",
  startedAt: 1000,
  endedAt: 2000,
};

const auditResult: AuditResultRecord = {
  workspaceId: "aaaaaaaaaa",
  at: 3000,
  checks: [
    { name: "engine", result: "ok" },
    { name: "network", result: "fail", cause: "no route" },
    { name: "disk", result: "not_known", cause: "no answer" },
  ],
};

const failedStart: FailedStartRecord = {
  workspaceId: "aaaaaaaaaa",
  at: 4000,
  explanation: "The main container did not start. ".repeat(100),
};

const removal: RemovalRecord = {
  id: "aaaaaaaaaa",
  name: "removed-workspace",
  projectId: "cccccccccc",
  hostId: "dddddddddd",
  state: "stopped",
  by: { kind: "person", workspaceId: "aaaaaaaaaa", name: "A Person", via: "window" },
  why: "The task is complete.",
  at: 5000,
  taskId: "eeeeeeeeee",
  saved: "refs/manamurl/aaaaaaaaaa/",
  omitted: ["large-file.bin", "nested-repository"],
  lossConfirmed: true,
  hostLost: false,
};

test("DAT-9: the records of runs and removals keep their contents", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-runs-"));
  try {
    const first = await openTestStore(stateDirectory);
    await putRecord(first, agentRunKind, agentRun);
    await putRecord(first, auditResultKind, auditResult);
    await putRecord(first, failedStartKind, failedStart);
    await putRecord(first, removalKind, removal);
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      expect(getRecord(second, agentRunKind, agentRun)).toEqual(agentRun);
      expect(getRecord(second, auditResultKind, auditResult)).toEqual(auditResult);
      expect(getRecord(second, failedStartKind, failedStart)).toEqual(failedStart);
      expect(getRecord(second, removalKind, removal)).toEqual(removal);
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-9: a removal record refers to nothing", () => {
  expect(failedStartKind.refs(failedStart)).toEqual([]);
  expect(removalKind.refs(removal)).toEqual([]);
  expect(agentRunKind.refs(agentRun)).toEqual([{ kind: "workspace", parts: ["aaaaaaaaaa"] }]);
});
