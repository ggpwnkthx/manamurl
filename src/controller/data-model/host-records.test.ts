import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import type { Outcome } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  controllerIdentityKind,
  harnessOnHostKind,
  harnessVersionKind,
  hostCleanupKind,
  hostKind,
  machineMoveKind,
} from "../../shared/records/hosts";
import { TestClock } from "../../testing/test-clock";
import type { Store } from "../store/store";
import { openStore } from "../store/store";

async function open(directory: string): Promise<Store> {
  const result: Outcome<Store, string> = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock: new TestClock(1_700_000_000_000),
  });
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
    case "unknown":
      throw new Bug(`could not open the store: ${result.kind}`);
    default:
      return assertNever(result);
  }
}

test("DAT-9: each record of table 2 keeps its contents", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-host-records-"));
  try {
    const controllerIdentity = { controllerId: "controller-one", schemaVersion: 7 };
    const machineMove = { oldMachineId: "machine-old-one" };
    const host = {
      id: "0123456789",
      name: "host-alpha",
      ssh: {
        target: "alice@example.test",
        port: 2222,
        identityFile: "/keys/host-alpha",
      },
      engine: "podman" as const,
      logins: true,
      maxWorkspaces: 37,
      mark: "host-mark-alpha",
      lastGoodCheck: 1_700_000_000_101,
    };
    const harnessVersion = {
      harness: "harness-alpha",
      version: "1.2.3-alpha",
      tests: { unit: "pass" as const, e2e: "fail" as const },
      current: true,
      publishedAt: 1_700_000_000_202,
      exception: true,
      integrity: "sha256:feedface",
      registryAnswerAt: 1_700_000_000_303,
    };
    const harnessOnHost = {
      hostId: "0123456789",
      harness: "harness-beta",
      versions: ["2.0.0", "2.1.0"],
      lastGoodVersion: "2.1.0",
      failureCause: "connection_lost",
      lastGoodImage: "image-digest-gamma",
    };
    const hostCleanup = {
      hostId: "local",
      object: "volume" as const,
      name: "cleanup-volume-delta",
      projectId: "aaaaaaaaaa",
    };

    const store = await open(directory);
    expect((await store.put(controllerIdentityKind, controllerIdentity)).kind).toBe("success");
    expect((await store.put(machineMoveKind, machineMove)).kind).toBe("success");
    expect((await store.put(hostKind, host)).kind).toBe("success");
    expect((await store.put(harnessVersionKind, harnessVersion)).kind).toBe("success");
    expect((await store.put(harnessOnHostKind, harnessOnHost)).kind).toBe("success");
    expect((await store.put(hostCleanupKind, hostCleanup)).kind).toBe("success");
    await store.close();

    const reopened = await open(directory);
    try {
      expect(reopened.list(controllerIdentityKind).map((record) => record.value)).toEqual([
        controllerIdentity,
      ]);
      expect(reopened.list(machineMoveKind).map((record) => record.value)).toEqual([machineMove]);
      expect(reopened.list(hostKind).map((record) => record.value)).toEqual([host]);
      expect(reopened.list(harnessVersionKind).map((record) => record.value)).toEqual([
        harnessVersion,
      ]);
      expect(reopened.list(harnessOnHostKind).map((record) => record.value)).toEqual([
        harnessOnHost,
      ]);
      expect(reopened.list(hostCleanupKind).map((record) => record.value)).toEqual([hostCleanup]);
    } finally {
      await reopened.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("DAT-9: a host cleanup refers to its host", () => {
  const refs = hostCleanupKind.refs({
    hostId: "local",
    object: "container",
    name: "cleanup-container",
    projectId: "aaaaaaaaaa",
  });
  expect(refs).toEqual([{ kind: "host", parts: ["local"] }]);
});

test("DAT-9: no two kinds have one name", () => {
  const names = ALL_RECORD_KINDS.map((kind) => kind.name);
  expect(new Set(names).size).toBe(names.length);
});
