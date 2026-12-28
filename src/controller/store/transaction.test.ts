import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { failure, success } from "../../shared/outcome";
import { TEST_KIND } from "../../testing/test-kind";
import type { StoreFaults } from "./faults";
import { openStore, type Store } from "./store";

const childScript = join(import.meta.dir, "../../testing/store-child.ts");

async function withStateDirectory(run: (stateDirectory: string) => Promise<void>): Promise<void> {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-store-"));
  try {
    await run(stateDirectory);
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
}

async function openTestStore(stateDirectory: string, faults?: StoreFaults): Promise<Store> {
  const result = await openStore({
    stateDirectory,
    kinds: [TEST_KIND],
    clock: systemClock,
    ...(faults === undefined ? {} : { faults }),
  });
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

async function runChild(
  stateDirectory: string,
  arguments_: readonly string[],
): Promise<{ code: number; stdout: string }> {
  const child = Bun.spawn(["bun", childScript, stateDirectory, ...arguments_], {
    stdout: "pipe",
    stderr: "ignore",
  });
  const stdout = child.stdout;
  if (stdout === undefined) {
    throw new Error("child has no standard output");
  }
  const text = await new Response(stdout).text();
  const code = await child.exited;
  return { code, stdout: text };
}

// These tests start child processes of the build tree. The limit is for a machine under load, not a measurement.
const CHILD_TEST_LIMIT_MS = 30000;

test(
  "STO-5: a killed process loses no confirmed change",
  async () => {
    await withStateDirectory(async (stateDirectory) => {
      const child = Bun.spawn(["bun", childScript, stateDirectory, "write", "1000"], {
        stdout: "pipe",
        stderr: "ignore",
      });
      const stdout = child.stdout;
      if (stdout === undefined) {
        throw new Error("child has no standard output");
      }
      const reader = stdout.getReader();
      const decoder = new TextDecoder();
      const lines: string[] = [];
      let buffer = "";
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) {
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          let newline = buffer.indexOf("\n");
          while (newline >= 0) {
            const line = buffer.slice(0, newline);
            buffer = buffer.slice(newline + 1);
            lines.push(line);
            if (line === "confirmed 20") {
              process.kill(child.pid, "SIGKILL");
            }
            newline = buffer.indexOf("\n");
          }
        }
      } finally {
        reader.releaseLock();
        await child.exited;
      }

      expect(lines).toContain("confirmed 20");
      const confirmedIds = lines
        .map((line) => /^confirmed (\d+)$/.exec(line)?.[1])
        .filter((id): id is string => id !== undefined);
      expect(confirmedIds.length).toBeGreaterThanOrEqual(20);

      const store = await openTestStore(stateDirectory);
      try {
        for (const id of confirmedIds) {
          expect(store.get(TEST_KIND, [`r${id}`]).found).toBe(true);
        }
      } finally {
        await store.close();
      }
    });
  },
  CHILD_TEST_LIMIT_MS,
);

test("STO-6: a failed second write keeps all old values", async () => {
  await withStateDirectory(async (stateDirectory) => {
    const faults: StoreFaults = {};
    const store = await openTestStore(stateDirectory, faults);
    try {
      for (const id of ["a", "b", "c"]) {
        const result = await store.put(TEST_KIND, { id, text: "old", count: 0 });
        expect(result.kind).toBe("success");
      }

      faults.failAtWrite = 2;
      const changed = await store.transact((tx) => {
        for (const id of ["a", "b", "c"]) {
          tx.put(TEST_KIND, { id, text: "new", count: 0 });
        }
        return success(true);
      });
      expect(changed.kind).toBe("failure");
      if (changed.kind === "failure") {
        expect(changed.reason).toBe("not_writable");
      }

      for (const id of ["a", "b", "c"]) {
        const record = store.get(TEST_KIND, [id]);
        expect(record.found).toBe(true);
        if (record.found) {
          expect(record.item.text).toBe("old");
        }
      }
    } finally {
      await store.close();
    }

    const reopened = await openTestStore(stateDirectory);
    try {
      for (const id of ["a", "b", "c"]) {
        const record = reopened.get(TEST_KIND, [id]);
        expect(record.found).toBe(true);
        if (record.found) {
          expect(record.item.text).toBe("old");
        }
      }
    } finally {
      await reopened.close();
    }
  });
});

test(
  "STO-7: a kill at each write leaves all old or all new",
  async () => {
    for (const killAtWrite of [1, 2, 3]) {
      await withStateDirectory(async (stateDirectory) => {
        const result = await runChild(stateDirectory, ["change", String(killAtWrite)]);
        expect(result.stdout).not.toContain("changed");

        const store = await openTestStore(stateDirectory);
        try {
          for (const id of ["a", "b", "c"]) {
            const record = store.get(TEST_KIND, [id]);
            expect(record.found).toBe(true);
            if (record.found) {
              expect(record.item.text).toBe("old");
            }
          }
        } finally {
          await store.close();
        }
      });
    }

    await withStateDirectory(async (stateDirectory) => {
      const result = await runChild(stateDirectory, ["change", "0"]);
      expect(result.code).toBe(0);
      expect(result.stdout).toContain("changed");

      const store = await openTestStore(stateDirectory);
      try {
        for (const id of ["a", "b", "c"]) {
          const record = store.get(TEST_KIND, [id]);
          expect(record.found).toBe(true);
          if (record.found) {
            expect(record.item.text).toBe("new");
          }
        }
      } finally {
        await store.close();
      }
    });
  },
  CHILD_TEST_LIMIT_MS,
);

test("STO-11: two concurrent changes of one record both stay", async () => {
  await withStateDirectory(async (stateDirectory) => {
    const store = await openTestStore(stateDirectory);
    try {
      const seeded = await store.put(TEST_KIND, { id: "a", text: "old", count: 1 });
      expect(seeded.kind).toBe("success");

      const change = (patch: { text?: string; count?: number }) =>
        store.transact((tx) => {
          const record = tx.get(TEST_KIND, ["a"]);
          if (!record.found) {
            return failure("missing", "record a is absent");
          }
          tx.put(TEST_KIND, { ...record.item, ...patch });
          return success(true);
        });

      const first = change({ text: "new" });
      const second = change({ count: 9 });
      const results = await Promise.all([first, second]);
      for (const result of results) {
        expect(result.kind).toBe("success");
      }

      const record = store.get(TEST_KIND, ["a"]);
      expect(record.found).toBe(true);
      if (record.found) {
        expect(record.item.text).toBe("new");
        expect(record.item.count).toBe(9);
      }
    } finally {
      await store.close();
    }
  });
});
