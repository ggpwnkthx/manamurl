import { expect, onTestFinished, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IdSource } from "../shared/id-source";
import { SequenceIdSource } from "../testing/test-clock";
import { loadServerToken } from "./token";

async function makeTempDir(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-server-token-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test("API-34: the token has 32 random bytes as base64url without padding", async () => {
  const directory = await makeTempDir();
  const base = new SequenceIdSource();
  const counts: number[] = [];
  const ids: IdSource = {
    randomId(length) {
      return base.randomId(length);
    },
    randomBytes(count) {
      counts.push(count);
      return base.randomBytes(count);
    },
  };
  const state = await loadServerToken(join(directory, "server.json"), ids);
  expect(state.kind).toBe("ready");
  if (state.kind !== "ready") {
    return;
  }
  expect(counts).toEqual([32]);
  expect(state.token.reveal()).toMatch(/^[A-Za-z0-9_-]{43}$/);
});

test("API-35: a contact file that is not readable stays unchanged and gives no token", async () => {
  const directory = await makeTempDir();
  const directoryPath = join(directory, "as-directory.json");
  await mkdir(directoryPath);
  const directoryState = await loadServerToken(directoryPath, new SequenceIdSource());
  expect(directoryState.kind).toBe("closed");
  if (directoryState.kind === "closed") {
    expect(directoryState.cause.length).toBeGreaterThan(0);
  }
  expect((await stat(directoryPath)).isDirectory()).toBe(true);

  const filePath = join(directory, "bad.json");
  await writeFile(filePath, "{");
  const fileState = await loadServerToken(filePath, new SequenceIdSource());
  expect(fileState.kind).toBe("closed");
  if (fileState.kind === "closed") {
    expect(fileState.cause.length).toBeGreaterThan(0);
  }
  expect(await readFile(filePath, "utf8")).toBe("{");
});

test("CMP-37: an absent or empty token in the file gives no access", async () => {
  const directory = await makeTempDir();
  const files: readonly (readonly [string, string])[] = [
    ["absent.json", '{"address":"x"}'],
    ["empty.json", '{"address":"x","token":""}'],
  ];
  for (const [name, text] of files) {
    const path = join(directory, name);
    await writeFile(path, text);
    const state = await loadServerToken(path, new SequenceIdSource());
    expect(state.kind).toBe("closed");
  }
});
