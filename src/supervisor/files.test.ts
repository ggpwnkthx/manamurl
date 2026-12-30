import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  appendFile,
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemIdSource } from "../shared/id-source";
import { newOperationId } from "../shared/records/identifiers";
import { TestClock } from "../testing/test-clock";
import { fileHandlers, READ_LIMIT_BYTES } from "./files";
import { type OperationRecord, openOperationRecord } from "./operation-record";

function method(handlers: ReturnType<typeof fileHandlers>, name: string) {
  const handler = handlers[name];
  if (handler === undefined) {
    throw new Error(`missing handler: ${name}`);
  }
  return handler;
}

function openRecord(root: string, clock: TestClock): OperationRecord {
  const opened = openOperationRecord(join(root, "operations.sqlite"), clock);
  if (opened.kind !== "success") {
    throw new Error(`cannot open the operation record: ${opened.message}`);
  }
  return opened.value;
}

test("LNK-33: a file of 20 MiB arrives and one byte more is refused", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-files-read-"));
  let record: OperationRecord | undefined;
  try {
    const current = openRecord(root, new TestClock(1000));
    record = current;
    const path = join(root, "data.bin");
    const bytes = Buffer.alloc(READ_LIMIT_BYTES, 0x61);
    await writeFile(path, bytes);
    const read = method(fileHandlers([root], current), "fs.read");

    const ok = await read({ path });
    expect(ok.kind).toBe("success");
    if (ok.kind === "success") {
      const value = ok.value as { contents: string; version: string };
      expect(value.version).toBe(createHash("sha256").update(bytes).digest("hex"));
      expect(value.contents).toBe(bytes.toString("base64"));
    }

    await appendFile(path, "b");
    const tooLarge = await read({ path });
    expect(tooLarge.kind).toBe("failure");
    if (tooLarge.kind === "failure") {
      expect(tooLarge.reason).toBe("too_large");
      expect(tooLarge.message).toContain("20971521");
    }
  } finally {
    record?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("LNK-34: a list has at most 5000 items and a mark", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-files-list-"));
  let record: OperationRecord | undefined;
  try {
    const current = openRecord(root, new TestClock(1000));
    record = current;
    const directory = join(root, "many");
    await mkdir(directory);
    const names = Array.from(
      { length: 5001 },
      (_, index) => `file-${String(index).padStart(5, "0")}`,
    );
    for (let start = 0; start < names.length; start += 200) {
      await Promise.all(
        names.slice(start, start + 200).map((name) => writeFile(join(directory, name), "")),
      );
    }
    const list = method(fileHandlers([root], current), "fs.list");

    const first = await list({ path: directory });
    expect(first.kind).toBe("success");
    if (first.kind === "success") {
      const value = first.value as {
        items: { name: string; kind: string; size: number }[];
        cut: boolean;
      };
      expect(value.items).toHaveLength(5000);
      expect(value.cut).toBe(true);
    }

    await unlink(join(directory, "file-00000"));
    const second = await list({ path: directory });
    expect(second.kind).toBe("success");
    if (second.kind === "success") {
      const value = second.value as {
        items: { name: string; kind: string; size: number }[];
        cut: boolean;
      };
      expect(value.items).toHaveLength(5000);
      expect(value.cut).toBe(false);
    }
  } finally {
    record?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("LNK-34: a directory without permission is an error", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-files-denied-"));
  let record: OperationRecord | undefined;
  const directory = join(root, "closed");
  await mkdir(directory);
  try {
    const current = openRecord(root, new TestClock(1000));
    record = current;
    await chmod(directory, 0o000);
    const list = method(fileHandlers([root], current), "fs.list");
    const result = await list({ path: directory });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.message.startsWith("not_readable")).toBe(true);
    }
  } finally {
    record?.close();
    await chmod(directory, 0o700);
    await rm(root, { recursive: true, force: true });
  }
});

test("LNK-28: a write with an old version is refused", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-files-old-version-"));
  let record: OperationRecord | undefined;
  try {
    const clock = new TestClock(1000);
    const current = openRecord(root, clock);
    record = current;
    const path = join(root, "notes.txt");
    await writeFile(path, "old");
    const handlers = fileHandlers([root], current);
    const read = method(handlers, "fs.read");
    const first = await read({ path });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") {
      return;
    }
    const firstVersion = (first.value as { version: string }).version;
    await writeFile(path, "new");

    const write = method(handlers, "fs.write");
    const result = await write({
      op: newOperationId(systemIdSource, clock),
      path,
      contents: Buffer.from("written").toString("base64"),
      saveVersion: firstVersion,
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.message.startsWith("version_changed")).toBe(true);
    }
    expect(await readFile(path, "utf8")).toBe("new");
    const names = await readdir(root);
    expect(names.some((name) => name.includes(".manamurl-"))).toBe(false);
  } finally {
    record?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("LNK-28: a write with the present version succeeds one time", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-files-present-version-"));
  let record: OperationRecord | undefined;
  try {
    const clock = new TestClock(1000);
    const current = openRecord(root, clock);
    record = current;
    const path = join(root, "notes.txt");
    await writeFile(path, "old");
    await chmod(path, 0o640);
    const handlers = fileHandlers([root], current);
    const read = method(handlers, "fs.read");
    const before = await read({ path });
    expect(before.kind).toBe("success");
    if (before.kind !== "success") {
      return;
    }
    const version = (before.value as { version: string }).version;
    const write = method(handlers, "fs.write");
    const request = {
      op: newOperationId(systemIdSource, clock),
      path,
      contents: Buffer.from("new").toString("base64"),
      saveVersion: version,
    };

    const first = await write(request);
    expect(first.kind).toBe("success");
    if (first.kind === "success") {
      expect(first.value).toEqual({
        state: "done",
        result: {
          path,
          version: createHash("sha256").update("new").digest("hex"),
        },
      });
    }
    expect(await readFile(path, "utf8")).toBe("new");
    expect((await stat(path)).mode & 0o777).toBe(0o640);
    const modified = (await stat(path)).mtimeMs;

    const second = await write(request);
    expect(second).toEqual(first);
    expect((await stat(path)).mtimeMs).toBe(modified);
  } finally {
    record?.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("LNK-28: a new file is not written over an existing one", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-files-absent-version-"));
  let record: OperationRecord | undefined;
  try {
    const clock = new TestClock(1000);
    const current = openRecord(root, clock);
    record = current;
    const existing = join(root, "existing.txt");
    await writeFile(existing, "existing");
    const handlers = fileHandlers([root], current);
    const write = method(handlers, "fs.write");

    const refused = await write({
      op: newOperationId(systemIdSource, clock),
      path: existing,
      contents: Buffer.from("overwrite").toString("base64"),
      saveVersion: "absent",
    });
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.message.startsWith("version_changed")).toBe(true);
    }
    expect(await readFile(existing, "utf8")).toBe("existing");

    const fresh = join(root, "fresh.txt");
    const made = await write({
      op: newOperationId(systemIdSource, clock),
      path: fresh,
      contents: Buffer.from("fresh").toString("base64"),
      saveVersion: "absent",
    });
    expect(made.kind).toBe("success");
    if (made.kind === "success") {
      expect(made.value).toEqual({
        state: "done",
        result: {
          path: fresh,
          version: createHash("sha256").update("fresh").digest("hex"),
        },
      });
    }
    expect(await readFile(fresh, "utf8")).toBe("fresh");
    const names = await readdir(root);
    expect(names.some((name) => name.includes(".manamurl-"))).toBe(false);
  } finally {
    record?.close();
    await rm(root, { recursive: true, force: true });
  }
});
