import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  type DevicePermissionRecord,
  type DeviceRecord,
  deviceKind,
  devicePermissionKind,
  type ForwardRecord,
  forwardKind,
  type PreviewRecord,
  type PublishedBranchRecord,
  type PullRequestRecord,
  previewKind,
  publishedBranchKind,
  pullRequestKind,
} from "../../shared/records/connections";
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

test("DAT-9: the records of connections and devices keep their contents", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-connection-records-"));
  try {
    const forward: ForwardRecord = {
      workspaceId: "aaaaaaaaaa",
      port: 8080,
      localPort: 18080,
      closedByPerson: true,
    };
    const preview: PreviewRecord = {
      workspaceId: "aaaaaaaaaa",
      port: 3000,
      address: "https://preview.example.test/aaaaaaaaaa",
    };
    const publishedBranch: PublishedBranchRecord = {
      workspaceId: "aaaaaaaaaa",
      branch: "feature/published",
      commit: "0123456789abcdef0123456789abcdef01234567",
    };
    const pullRequest: PullRequestRecord = {
      workspaceId: "aaaaaaaaaa",
      branch: "feature/pulled",
      number: 42,
      address: "https://example.test/pulls/42",
      state: "open",
      stateAt: 1_700_000_000_123,
    };
    const device: DeviceRecord = {
      identity: "bbbbbbbbbb",
      name: "device-one",
      devicePort: 4000,
      additionalIdentities: ["cccccccccc", "dddddddddd"],
    };
    const devicePermission: DevicePermissionRecord = {
      device: "bbbbbbbbbb",
      scope: "workspace",
      scopeId: "aaaaaaaaaa",
      decision: "allow",
      suspended: true,
    };

    const first = await openTestStore(stateDirectory);
    expect((await first.put(forwardKind, forward)).kind).toBe("success");
    expect((await first.put(previewKind, preview)).kind).toBe("success");
    expect((await first.put(publishedBranchKind, publishedBranch)).kind).toBe("success");
    expect((await first.put(pullRequestKind, pullRequest)).kind).toBe("success");
    expect((await first.put(deviceKind, device)).kind).toBe("success");
    expect((await first.put(devicePermissionKind, devicePermission)).kind).toBe("success");
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      expect(second.get(forwardKind, forwardKind.key(forward))).toEqual({
        found: true,
        item: forward,
      });
      expect(second.get(previewKind, previewKind.key(preview))).toEqual({
        found: true,
        item: preview,
      });
      expect(second.get(publishedBranchKind, publishedBranchKind.key(publishedBranch))).toEqual({
        found: true,
        item: publishedBranch,
      });
      expect(second.get(pullRequestKind, pullRequestKind.key(pullRequest))).toEqual({
        found: true,
        item: pullRequest,
      });
      expect(second.get(deviceKind, deviceKind.key(device))).toEqual({
        found: true,
        item: device,
      });
      expect(second.get(devicePermissionKind, devicePermissionKind.key(devicePermission))).toEqual({
        found: true,
        item: devicePermission,
      });
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});

test("DAT-6: branches a/b and a-b give two pull request records", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-pull-requests-"));
  try {
    const slashBranch: PullRequestRecord = {
      workspaceId: "eeeeeeeeee",
      branch: "a/b",
      number: 1,
      address: "https://example.test/pulls/1",
      state: "open",
      stateAt: 2000,
    };
    const dashBranch: PullRequestRecord = {
      workspaceId: "eeeeeeeeee",
      branch: "a-b",
      number: 2,
      address: "https://example.test/pulls/2",
      state: "open",
      stateAt: 3000,
    };

    const first = await openTestStore(stateDirectory);
    expect((await first.put(pullRequestKind, slashBranch)).kind).toBe("success");
    expect((await first.put(pullRequestKind, dashBranch)).kind).toBe("success");
    await first.close();

    const second = await openTestStore(stateDirectory);
    try {
      const records = second.list(pullRequestKind);
      expect(records).toHaveLength(2);
      const byBranch = new Map(records.map((record) => [record.value.branch, record.value.number]));
      expect(byBranch.get("a/b")).toBe(1);
      expect(byBranch.get("a-b")).toBe(2);
    } finally {
      await second.close();
    }
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
