import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { Bug } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import { type Outcome, success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type HostRecord, hostKind } from "../../shared/records/hosts";
import {
  type ProjectRecord,
  projectKind,
  type WorkspaceRecord,
  workspaceKind,
} from "../../shared/records/projects";
import { defineKind, type RecordKind } from "../../shared/records/record-kind";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import {
  createHostRecord,
  createProjectRecord,
  createWorkspaceRecord,
  renameHost,
  renameWorkspace,
} from "./create";
import { isIdentifierUsed, reserveId } from "./reserve";

const historyKind = defineKind({
  name: "taskHistory",
  schema: z.strictObject({
    id: z.string(),
    workspaceId: z.string(),
  }),
  key: (value) => [value.id],
});

class RepeatThenVaryIdSource implements IdSource {
  private calls = 0;

  randomId(length: number): string {
    return "0".repeat(length);
  }

  randomBytes(count: number): Uint8Array {
    const call = this.calls;
    this.calls += 1;
    const byte = call < 2 ? 0x00 : 0x11;
    return new Uint8Array(count).fill(byte);
  }
}

class FillIdSource implements IdSource {
  private call = 0;

  randomId(length: number): string {
    return "0".repeat(length);
  }

  randomBytes(count: number): Uint8Array {
    const call = this.call;
    this.call += 1;
    return new Uint8Array(count).fill(call);
  }
}

class GivenShortIds implements IdSource {
  private index = 0;

  constructor(private readonly bytes: readonly number[]) {}

  randomId(length: number): string {
    return "0".repeat(length);
  }

  randomBytes(count: number): Uint8Array {
    const last = this.bytes[this.bytes.length - 1] ?? 0;
    const byte = this.bytes[Math.min(this.index, this.bytes.length - 1)] ?? last;
    this.index += 1;
    return new Uint8Array(count).fill(byte);
  }
}

async function requireStore(
  directory: string,
  kinds: readonly RecordKind<unknown>[] = ALL_RECORD_KINDS,
): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds,
    clock: new TestClock(1_000),
  });
  if (opened.kind !== "success") {
    throw new Bug(`the store did not open: ${opened.kind}`);
  }
  return opened.value;
}

async function withDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-reserve-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function newProject(name: string): Omit<ProjectRecord, "id"> {
  return {
    name,
    source: "https://example.com/demo.git",
    settings: {},
    approvedAddresses: [],
  };
}

function newHost(name: string): Omit<HostRecord, "id"> {
  return {
    name,
    logins: true,
    maxWorkspaces: 2,
  };
}

function newWorkspace(
  name: string,
  projectId: string,
  hostId: string,
): Omit<WorkspaceRecord, "id"> {
  return {
    name,
    projectId,
    hostId,
    state: "stopped",
    role: "independent",
    agentStartMark: "none",
    branch: "main",
    baseCommit: "0123456789abcdef0123456789abcdef01234567",
    startSettings: {},
    archived: false,
    pinned: false,
  };
}

test("DAT-2: two requests with the same random value get two identifiers", async () => {
  await withDirectory(async (directory) => {
    const store = await requireStore(directory);
    try {
      const ids = new RepeatThenVaryIdSource();
      const firstPromise = createProjectRecord(store, ids, newProject("first-project"));
      const secondPromise = createProjectRecord(store, ids, newProject("second-project"));
      const [first, second] = await Promise.all([firstPromise, secondPromise]);
      expect(first.kind).toBe("success");
      expect(second.kind).toBe("success");
      if (first.kind !== "success" || second.kind !== "success") {
        return;
      }
      expect(first.value.id).not.toBe(second.value.id);
      expect(first.value.name).toBe("first-project");
      expect(second.value.name).toBe("second-project");
      const stored = store.list(projectKind).map((record) => record.value);
      expect(stored.map((record) => record.name).sort()).toEqual([
        "first-project",
        "second-project",
      ]);
      expect(new Set(stored.map((record) => record.id)).size).toBe(2);
    } finally {
      await store.close();
    }
  });
});

test("DAT-3: a rename and a new open keep the identifiers", async () => {
  await withDirectory(async (directory) => {
    const store = await requireStore(directory);
    let workspaceId = "";
    let hostId = "";
    let projectId = "";
    try {
      const ids = new FillIdSource();
      const project = await createProjectRecord(store, ids, newProject("project-one"));
      if (project.kind !== "success") {
        throw new Bug(`the project was not created: ${project.kind}`);
      }
      const host = await createHostRecord(store, ids, newHost("host-one"));
      if (host.kind !== "success") {
        throw new Bug(`the host was not created: ${host.kind}`);
      }
      const workspace = await createWorkspaceRecord(
        store,
        ids,
        newWorkspace("workspace-one", project.value.id, host.value.id),
      );
      if (workspace.kind !== "success") {
        throw new Bug(`the workspace was not created: ${workspace.kind}`);
      }
      workspaceId = workspace.value.id;
      hostId = host.value.id;
      projectId = project.value.id;

      const renamedWorkspace = await renameWorkspace(store, workspaceId, "workspace-two");
      expect(renamedWorkspace.kind).toBe("success");
      const renamedHost = await renameHost(store, hostId, "host-two");
      expect(renamedHost.kind).toBe("success");
    } finally {
      await store.close();
    }

    const reopened = await requireStore(directory);
    try {
      const workspace = reopened.get(workspaceKind, [workspaceId]);
      expect(workspace.found).toBe(true);
      if (workspace.found) {
        expect(workspace.item.id).toBe(workspaceId);
        expect(workspace.item.hostId).toBe(hostId);
        expect(workspace.item.projectId).toBe(projectId);
        expect(workspace.item.name).toBe("workspace-two");
      }
      const host = reopened.get(hostKind, [hostId]);
      expect(host.found).toBe(true);
      if (host.found) {
        expect(host.item.id).toBe(hostId);
        expect(host.item.name).toBe("host-two");
      }
    } finally {
      await reopened.close();
    }
  });
});

test("DAT-7: the identifier of a removed workspace is not used again", async () => {
  await withDirectory(async (directory) => {
    const store = await requireStore(directory, [...ALL_RECORD_KINDS, historyKind]);
    try {
      const stored = await store.put(historyKind, {
        id: "history-1",
        workspaceId: "aaaaaaaaaa",
      });
      expect(stored.kind).toBe("success");
      expect(store.get(workspaceKind, ["aaaaaaaaaa"]).found).toBe(false);

      const ids = new GivenShortIds([0xaa, 0xbb]);
      let used: boolean | undefined;
      let reserved: Outcome<string, "no_free_identifier"> | undefined;
      const result = await store.transact<"unused">((tx) => {
        used = isIdentifierUsed(tx, workspaceKind, "aaaaaaaaaa", [workspaceKind, historyKind]);
        reserved = reserveId(tx, ids, workspaceKind, [workspaceKind, historyKind]);
        return success(true);
      });
      expect(result.kind).toBe("success");
      expect(used).toBe(true);
      expect(reserved).toEqual(success("bbbbbbbbbb"));
    } finally {
      await store.close();
    }
  });
});

test("DAT-2: ten used identifiers are a failure", async () => {
  await withDirectory(async (directory) => {
    const store = await requireStore(directory);
    try {
      const existing: ProjectRecord = { ...newProject("existing-project"), id: "aaaaaaaaaa" };
      expect((await store.put(projectKind, existing)).kind).toBe("success");

      const result = await createProjectRecord(
        store,
        new GivenShortIds([0xaa]),
        newProject("another-project"),
      );
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("no_free_identifier");
      }
      expect(store.list(projectKind).map((record) => record.value)).toEqual([existing]);
    } finally {
      await store.close();
    }
  });
});
