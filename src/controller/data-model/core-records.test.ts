import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  type ProjectRecord,
  projectKind,
  type WorkspaceRecord,
  workspaceKind,
} from "../../shared/records/projects";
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

test("DAT-9: a project and a workspace keep their contents", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-core-records-"));
  const clock = new TestClock(1_000);
  try {
    const project: ProjectRecord = {
      id: "aaaaaaaaaa",
      name: "demo-project",
      source: "https://example.com/demo.git",
      settings: { model: "example-model", nested: { flag: true }, count: 2 },
      imageDigest: "sha256:0123456789abcdef",
      imageDigestAt: 123,
      approvedAddresses: ["example.com", "192.0.2.1"],
      refreshedAt: 456,
      refreshFailure: "the remote refused the refresh",
    };
    const workspace: WorkspaceRecord = {
      id: "bbbbbbbbbb",
      name: "demo-workspace",
      projectId: project.id,
      hostId: "local",
      state: "running",
      role: "orchestrator",
      agentStartMark: "started",
      supervisorInstance: "supervisor-1",
      explanation: "a person started it",
      branch: "feature/demo",
      baseCommit: "0123456789abcdef0123456789abcdef01234567",
      parentId: "cccccccccc",
      startSettings: { model: "example-model", temperature: 0.5 },
      archived: true,
      pinned: true,
      snapshotRun: true,
      networkFault: { cause: "no route to the network", at: 789 },
    };

    const store = await requireStore(directory, clock);
    expect((await store.put(projectKind, project)).kind).toBe("success");
    expect((await store.put(workspaceKind, workspace)).kind).toBe("success");
    await store.close();

    const reopened = await requireStore(directory, new TestClock(2_000));
    expect(reopened.get(projectKind, [project.id])).toEqual({ found: true, item: project });
    expect(reopened.get(workspaceKind, [workspace.id])).toEqual({
      found: true,
      item: workspace,
    });
    await reopened.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("DAT-9: a workspace refers to its project and its host", () => {
  const workspace: WorkspaceRecord = {
    id: "bbbbbbbbbb",
    name: "demo-workspace",
    projectId: "aaaaaaaaaa",
    hostId: "local",
    state: "stopped",
    role: "independent",
    agentStartMark: "none",
    branch: "main",
    baseCommit: "0123456789abcdef0123456789abcdef01234567",
    startSettings: {},
    archived: false,
    pinned: false,
  };

  expect(workspaceKind.refs(workspace)).toEqual([
    { kind: "project", parts: ["aaaaaaaaaa"] },
    { kind: "host", parts: ["local"] },
  ]);
});
