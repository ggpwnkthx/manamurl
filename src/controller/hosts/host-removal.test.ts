import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever } from "../../shared/bug";
import { failure, success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { projectKind, workspaceKind } from "../../shared/records/projects";
import { exampleProject, exampleWorkspace } from "../../testing/record-examples";
import { TestClock } from "../../testing/test-clock";
import { openStore, type Store } from "../store/store";
import { mayRemoveHost, readHostUse } from "./host-removal";

async function openTestStore(directory: string): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock: new TestClock(1000),
  });
  switch (opened.kind) {
    case "success":
      return opened.value;
    case "failure":
      throw new Error(`store did not open: ${opened.reason} ${opened.message}`);
    case "unknown":
      throw new Error(`store did not open: ${opened.cause} ${opened.message}`);
    default:
      return assertNever(opened);
  }
}

async function withStore(run: (directory: string, store: Store) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "host-removal-"));
  try {
    const store = await openTestStore(directory);
    try {
      await run(directory, store);
    } finally {
      await store.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("HST-49: a host with workspaces stays, also with an archived one", async () => {
  await withStore(async (_directory, store) => {
    const written = await store.transact((tx) => {
      tx.put(
        workspaceKind,
        exampleWorkspace({
          id: "aaa0001",
          name: "shop",
          hostId: "aaaaaaaaaa",
        }),
      );
      tx.put(
        workspaceKind,
        exampleWorkspace({
          id: "zzz0002",
          name: "old",
          hostId: "aaaaaaaaaa",
          archived: true,
        }),
      );
      return success(true);
    });
    expect(written.kind).toBe("success");

    const use = readHostUse(store, "aaaaaaaaaa");
    const refusal = mayRemoveHost("aaaaaaaaaa", use);
    expect(refusal).toEqual(
      failure("has_workspaces", "The host has these workspaces: shop, old (archived)."),
    );

    const other = mayRemoveHost("bbbbbbbbbb", readHostUse(store, "bbbbbbbbbb"));
    expect(other).toEqual(success(true));
  });
});

test("HST-50: a host that a project uses stays", async () => {
  await withStore(async (_directory, store) => {
    const written = await store.transact((tx) => {
      tx.put(
        projectKind,
        exampleProject({ id: "web001", name: "web", settings: { host: "aaaaaaaaaa" } }),
      );
      return success(true);
    });
    expect(written.kind).toBe("success");

    const refusal = mayRemoveHost("aaaaaaaaaa", readHostUse(store, "aaaaaaaaaa"));
    expect(refusal.kind).toBe("failure");
    if (refusal.kind === "failure") {
      expect(refusal.reason).toBe("used_by_projects");
      expect(refusal.message.startsWith("These projects use the host: web. ")).toBe(true);
    }
  });
});

test("HST-49: a bad record counts as a use", async () => {
  const directory = await mkdtemp(join(tmpdir(), "host-removal-"));
  const id = "badrec1";
  try {
    const first = await openTestStore(directory);
    try {
      const written = await first.transact((tx) => {
        tx.put(workspaceKind, exampleWorkspace({ id, name: "broken", hostId: "aaaaaaaaaa" }));
        return success(true);
      });
      expect(written.kind).toBe("success");
    } finally {
      await first.close();
    }

    const db = new Database(join(directory, "store.db"));
    try {
      db.run("UPDATE records SET value = ? WHERE kind = ? AND key = ?", [
        "{}",
        "workspace",
        JSON.stringify([id]),
      ]);
    } finally {
      db.close();
    }

    const second = await openTestStore(directory);
    try {
      const refusal = mayRemoveHost("bbbbbbbbbb", readHostUse(second, "bbbbbbbbbb"));
      expect(refusal).toEqual(
        failure(
          "has_workspaces",
          `The host has these workspaces: ${JSON.stringify([id])} (record not readable).`,
        ),
      );
    } finally {
      await second.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("HST-1: the local host stays", () => {
  const refusal = mayRemoveHost("local", { workspaces: [], projects: [], badRecords: [] });
  expect(refusal).toEqual(failure("local_host", "The local host always stays."));
});
