import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { appendFile, chmod, mkdir, mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileHandlers, READ_LIMIT_BYTES } from "./files";

function method(handlers: ReturnType<typeof fileHandlers>, name: string) {
  const handler = handlers[name];
  if (handler === undefined) {
    throw new Error(`missing handler: ${name}`);
  }
  return handler;
}

test("LNK-33: a file of 20 MiB arrives and one byte more is refused", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-files-read-"));
  try {
    const path = join(root, "data.bin");
    const bytes = Buffer.alloc(READ_LIMIT_BYTES, 0x61);
    await writeFile(path, bytes);
    const read = method(fileHandlers([root]), "fs.read");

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
    await rm(root, { recursive: true, force: true });
  }
});

test("LNK-34: a list has at most 5000 items and a mark", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-files-list-"));
  try {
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
    const list = method(fileHandlers([root]), "fs.list");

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
    await rm(root, { recursive: true, force: true });
  }
});

test("LNK-34: a directory without permission is an error", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-files-denied-"));
  const directory = join(root, "closed");
  await mkdir(directory);
  try {
    await chmod(directory, 0o000);
    const list = method(fileHandlers([root]), "fs.list");
    const result = await list({ path: directory });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.message.startsWith("not_readable")).toBe(true);
    }
  } finally {
    await chmod(directory, 0o700);
    await rm(root, { recursive: true, force: true });
  }
});
