import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { projectKind, workspaceKind } from "../../shared/records/projects";
import type { RecordKind } from "../../shared/records/record-kind";
import { agentRunKind, removalKind } from "../../shared/records/runs";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import { findMissingReferences } from "./missing-references";

async function openAt(stateDirectory: string): Promise<Store> {
  const opened = await openStore({
    stateDirectory,
    kinds: ALL_RECORD_KINDS,
    clock: new TestClock(1000),
  });
  if (opened.kind !== "success") {
    throw new Error(`the store did not open: ${opened.message}`);
  }
  return opened.value;
}

function kindNamed(name: string): RecordKind<unknown> {
  const kind = ALL_RECORD_KINDS.find((entry) => entry.name === name);
  if (kind === undefined) {
    throw new Error(`no kind ${name}`);
  }
  return kind;
}

function project(id: string) {
  return {
    id,
    name: id,
    source: "https://example.invalid/repo",
    settings: {},
    approvedAddresses: [],
  };
}

function workspace(id: string, projectId: string) {
  return {
    id,
    name: id,
    projectId,
    hostId: "local",
    state: "stopped" as const,
    role: "independent" as const,
    agentStartMark: "none" as const,
    branch: "main",
    baseCommit: "abc123",
    startSettings: {},
    archived: false,
    pinned: false,
  };
}

async function putHostAndProjects(store: Store, projectIds: readonly string[]): Promise<void> {
  expect(
    (
      await store.put(kindNamed("host"), {
        id: "local",
        name: "local",
        logins: false,
        maxWorkspaces: 2,
      })
    ).kind,
  ).toBe("success");
  for (const id of projectIds) {
    expect((await store.put(projectKind, project(id))).kind).toBe("success");
  }
}

test("DAT-31: a workspace of a deleted project is a problem and stays", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-missing-"));
  try {
    let store = await openAt(stateDirectory);
    await putHostAndProjects(store, ["aaaaaaaaaa", "bbbbbbbbbb"]);
    expect((await store.put(workspaceKind, workspace("workspace1", "aaaaaaaaaa"))).kind).toBe(
      "success",
    );
    expect((await store.put(workspaceKind, workspace("workspace2", "bbbbbbbbbb"))).kind).toBe(
      "success",
    );
    await store.close();

    const database = new Database(join(stateDirectory, "store.db"));
    database
      .query("DELETE FROM records WHERE kind = ? AND key = ?")
      .run("project", JSON.stringify(["aaaaaaaaaa"]));
    database.close();

    store = await openAt(stateDirectory);
    try {
      const missing = findMissingReferences(store, ALL_RECORD_KINDS);
      expect(missing).toHaveLength(1);
      expect(missing[0]?.kind).toBe("workspace");
      expect(missing[0]?.cause).toBe("refers to absent project aaaaaaaaaa");
      expect(store.list(workspaceKind)).toHaveLength(2);
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-31: a reference to a bad record has its own cause", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-missing-"));
  try {
    let store = await openAt(stateDirectory);
    await putHostAndProjects(store, ["aaaaaaaaaa", "bbbbbbbbbb"]);
    expect((await store.put(workspaceKind, workspace("workspace1", "aaaaaaaaaa"))).kind).toBe(
      "success",
    );
    expect((await store.put(workspaceKind, workspace("workspace2", "bbbbbbbbbb"))).kind).toBe(
      "success",
    );
    await store.close();

    const database = new Database(join(stateDirectory, "store.db"));
    database
      .query("UPDATE records SET value = ? WHERE kind = ? AND key = ?")
      .run("{", "project", JSON.stringify(["aaaaaaaaaa"]));
    database.close();

    store = await openAt(stateDirectory);
    try {
      const missing = findMissingReferences(store, ALL_RECORD_KINDS);
      expect(missing).toHaveLength(1);
      expect(missing[0]?.kind).toBe("workspace");
      expect(missing[0]?.cause).toBe("refers to bad project aaaaaaaaaa");
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-31: a reference to a removal record is not a fault", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-missing-"));
  try {
    const store = await openAt(stateDirectory);
    try {
      const workspaceId = "workspace01";
      expect(
        (
          await store.put(agentRunKind, {
            workspaceId,
            runId: "0000000001",
            harness: "test",
            harnessVersion: "1",
            startedAt: 1000,
          })
        ).kind,
      ).toBe("success");
      expect(
        (
          await store.put(removalKind, {
            id: workspaceId,
            name: "removed",
            projectId: "prj123",
            hostId: "local",
            state: "removed",
            by: { kind: "person" as const },
            at: 1000,
            omitted: [],
            lossConfirmed: false,
            hostLost: false,
          })
        ).kind,
      ).toBe("success");

      expect(findMissingReferences(store, ALL_RECORD_KINDS)).toEqual([]);

      const deleted = await store.transact((tx) => {
        tx.delete({ kind: "removal", parts: [workspaceId] });
        return success(true);
      });
      expect(deleted.kind).toBe("success");

      const missing = findMissingReferences(store, ALL_RECORD_KINDS);
      expect(missing).toHaveLength(1);
      expect(missing[0]?.kind).toBe("agentRun");
      expect(missing[0]?.cause).toBe(`refers to absent workspace ${workspaceId}`);
    } finally {
      await store.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
