import { afterEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import { success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type WorkspaceRecord, workspaceKind } from "../../shared/records/projects";
import { failedStartKind, type RemovalRecord } from "../../shared/records/runs";
import { TestClock } from "../../testing/test-clock";
import { removeWorkspaceRecords } from "../data-model/remove";
import { openStore, type Store } from "../store/store";
import { readExplanation, recordFailedStart } from "./failed-starts";

const disposers: (() => Promise<void>)[] = [];

afterEach(async () => {
  while (disposers.length > 0) {
    const dispose = disposers.pop();
    await dispose?.();
  }
});

async function openTestStore(clock: TestClock): Promise<Store> {
  const baseDirectory = existsSync("/dev/shm") ? "/dev/shm" : tmpdir();
  const directory = await mkdtemp(join(baseDirectory, "failed-starts-"));
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock,
  });
  if (opened.kind !== "success") {
    await rm(directory, { recursive: true, force: true });
    throw new Bug(`could not open the store: ${opened.kind}`);
  }
  const store = opened.value;
  disposers.push(async () => {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  });
  return store;
}

function workspaceRecord(id: string, name: string): WorkspaceRecord {
  return {
    id,
    name,
    projectId: "project01",
    hostId: "local",
    state: "running",
    role: "independent",
    agentStartMark: "none",
    branch: "main",
    baseCommit: "0000000",
    startSettings: {},
    archived: false,
    pinned: false,
  };
}

function removalRecord(id: string, name: string, at: number): RemovalRecord {
  return {
    id,
    name,
    projectId: "project01",
    hostId: "local",
    state: "running",
    by: { kind: "person" },
    at,
    omitted: [],
    lossConfirmed: false,
    hostLost: false,
  };
}

test("DGN-40: 210 failed starts keep the 200 newest after removals", async () => {
  const clock = new TestClock(1000);
  const store = await openTestStore(clock);
  const firstWorkspace = { id: "work01", name: "workspace-one" };
  const secondWorkspace = { id: "work02", name: "workspace-two" };

  for (const workspace of [firstWorkspace, secondWorkspace]) {
    const result = await store.transact((tx) => {
      tx.put(workspaceKind, workspaceRecord(workspace.id, workspace.name));
      return success(true);
    });
    expect(result.kind).toBe("success");
  }

  for (let index = 1; index <= 210; index++) {
    const workspace = index % 2 === 1 ? firstWorkspace : secondWorkspace;
    const recorded = await recordFailedStart(store, clock, workspace.id, `text ${index}`);
    expect(recorded.kind).toBe("success");
    clock.advance(1);
  }

  for (const workspace of [firstWorkspace, secondWorkspace]) {
    const removed = await removeWorkspaceRecords(
      store,
      removalRecord(workspace.id, workspace.name, clock.now()),
    );
    expect(removed.kind).toBe("success");
  }

  const remaining = store.list(failedStartKind);
  expect(remaining).toHaveLength(200);
  const texts = remaining
    .map((record) => record.value.explanation)
    .sort(
      (left, right) => Number(left.slice("text ".length)) - Number(right.slice("text ".length)),
    );
  expect(texts).toEqual(Array.from({ length: 200 }, (_, index) => `text ${index + 11}`));
});

test("DGN-39: one call gives the full explanation of a workspace", async () => {
  const clock = new TestClock(2000);
  const store = await openTestStore(clock);

  const first = await recordFailedStart(store, clock, "work01", "first explanation");
  expect(first.kind).toBe("success");
  clock.advance(1);
  const secondText = "x".repeat(100000);
  const secondAt = clock.now();
  const second = await recordFailedStart(store, clock, "work01", secondText);
  expect(second.kind).toBe("success");

  expect(readExplanation(store, "work01")).toEqual({
    found: true,
    item: { text: secondText, at: secondAt },
  });
  expect(readExplanation(store, "work02")).toEqual({ found: false });
});
