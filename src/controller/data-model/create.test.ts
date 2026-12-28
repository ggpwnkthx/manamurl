import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type HostRecord, hostKind } from "../../shared/records/hosts";
import {
  type ProjectRecord,
  projectKind,
  type WorkspaceRecord,
  workspaceKind,
} from "../../shared/records/projects";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import { createHostRecord, createWorkspaceRecord } from "./create";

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

async function withStore(run: (store: Store) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-create-records-"));
  const store = await requireStore(directory, new TestClock(1_000));
  try {
    await run(store);
  } finally {
    await store.close();
    await rm(directory, { recursive: true, force: true });
  }
}

function project(): ProjectRecord {
  return {
    id: "aaaaaaaaaa",
    name: "demo-project",
    source: "https://example.com/demo.git",
    settings: {},
    approvedAddresses: [],
  };
}

function host(id: string, name: string): HostRecord {
  return {
    id,
    name,
    logins: true,
    maxWorkspaces: 2,
  };
}

function newHost(name: string): Omit<HostRecord, "id"> {
  return {
    name,
    logins: true,
    maxWorkspaces: 2,
  };
}

function workspace(projectId: string, hostId: string): Omit<WorkspaceRecord, "id"> {
  return {
    name: "demo-workspace",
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

test("DAT-10: a workspace without a host, without a project and with two hosts is refused", async () => {
  await withStore(async (store) => {
    const base = workspace(project().id, "local");
    const withoutHost: Record<string, unknown> = { ...base };
    delete withoutHost.hostId;
    const withoutProject: Record<string, unknown> = { ...base };
    delete withoutProject.projectId;
    const withTwoHosts = { ...base, hostId: ["local", "b"] };

    for (const candidate of [withoutHost, withoutProject, withTwoHosts]) {
      const result = await createWorkspaceRecord(store, new FillIdSource(), candidate);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("invalid");
      }
    }
    expect(store.list(workspaceKind)).toEqual([]);
  });
});

test("DAT-10: a workspace of an absent host or project is refused", async () => {
  await withStore(async (store) => {
    const existingProject = project();
    expect((await store.put(projectKind, existingProject)).kind).toBe("success");

    const absentHost = await createWorkspaceRecord(
      store,
      new FillIdSource(),
      workspace(existingProject.id, "ffffffffff"),
    );
    expect(absentHost.kind).toBe("failure");
    if (absentHost.kind === "failure") {
      expect(absentHost.reason).toBe("host_absent");
    }

    const existingHost = host("1010101010", "host-one");
    expect((await store.put(hostKind, existingHost)).kind).toBe("success");

    const absentProject = await createWorkspaceRecord(
      store,
      new FillIdSource(),
      workspace("eeeeeeeeee", existingHost.id),
    );
    expect(absentProject.kind).toBe("failure");
    if (absentProject.kind === "failure") {
      expect(absentProject.reason).toBe("project_absent");
    }

    expect(store.list(workspaceKind)).toEqual([]);
  });
});

test("DAT-10: a workspace with one host and one project is stored", async () => {
  await withStore(async (store) => {
    const existingProject = project();
    const existingHost = host("1010101010", "host-one");
    expect((await store.put(projectKind, existingProject)).kind).toBe("success");
    expect((await store.put(hostKind, existingHost)).kind).toBe("success");

    const record = workspace(existingProject.id, existingHost.id);
    const result = await createWorkspaceRecord(store, new FillIdSource(), record);
    const expected: WorkspaceRecord = { ...record, id: "0000000000" };
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value).toEqual(expected);
    }
    expect(store.list(workspaceKind).map((stored) => stored.value)).toEqual([expected]);
  });
});

test("DAT-40: a host name differs in more than capital letters", async () => {
  await withStore(async (store) => {
    const first = await createHostRecord(store, new FillIdSource(), newHost("Build"));
    expect(first.kind).toBe("success");

    const second = await createHostRecord(store, new FillIdSource(), newHost("build"));
    expect(second.kind).toBe("failure");
    if (second.kind === "failure") {
      expect(second.reason).toBe("name_in_use");
      expect(second.message).toBe('the host "Build" has this name');
    }
    expect(store.list(hostKind).map((stored) => stored.value.name)).toEqual(["Build"]);
  });
});
