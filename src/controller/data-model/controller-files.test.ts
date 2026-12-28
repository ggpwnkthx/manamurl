import { expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { TestClock } from "../../testing/test-clock";
import { TEST_KIND } from "../../testing/test-kind";
import { resolveDirectories } from "../installation/directories";
import { openStore } from "../store/store";
import { controllerFiles } from "./controller-files";
import { makePrivateDirectory, readPrivateFile, writePrivateFile } from "./private-file";

async function withTemporaryDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-controller-files-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function modeOf(path: string): Promise<number> {
  return (await stat(path)).mode & 0o777;
}

test("DAT-34: each file of table 9 is in the directory of its row", () => {
  const dirs = resolveDirectories({ MANAMURL_HOME: "/x" }, "/home/person", "/tmp", 1000);
  const files = controllerFiles(dirs);

  expect(files.store).toBe("/x/state/store.db");
  expect(files.keyFile).toBe("/x/config/keys.json");
  expect(files.mirror("aaaaaaaaaa")).toBe("/x/data/mirrors/aaaaaaaaaa.git");

  expect(files.controllerIdentity.startsWith(`${dirs.state}/`)).toBe(true);
  expect(files.serverContact.startsWith(`${dirs.state}/`)).toBe(true);
  expect(files.modelCatalogCopy.startsWith(`${dirs.state}/`)).toBe(true);
  expect(files.logFile("controller.log").startsWith(`${dirs.state}/`)).toBe(true);

  expect(files.globalSettings.startsWith(`${dirs.config}/`)).toBe(true);
  expect(files.harnessDefinitions.startsWith(`${dirs.config}/`)).toBe(true);
  expect(files.loginFile.startsWith(`${dirs.config}/`)).toBe(true);
  expect(files.keyFile.startsWith(`${dirs.config}/`)).toBe(true);

  expect(files.mirror("aaaaaaaaaa").startsWith(`${dirs.data}/`)).toBe(true);
  expect(files.gitExtras("aaaaaaaaaa").startsWith(`${dirs.data}/`)).toBe(true);
  expect(files.skillRepository("aaaaaaaaaa").startsWith(`${dirs.data}/`)).toBe(true);

  expect(files.controlSockets).toBe(dirs.controlSockets);
});

test("DAT-35: no other account can read a file with the file mask 000", async () => {
  await withTemporaryDirectory(async (directory) => {
    const previousMask = process.umask(0);
    try {
      const file = join(directory, "private.txt");
      const written = await writePrivateFile(file, "secret text");
      expect(written.kind).toBe("success");
      expect(await modeOf(file)).toBe(0o600);

      const stateDirectory = join(directory, "state");
      const made = await makePrivateDirectory(stateDirectory);
      expect(made.kind).toBe("success");

      const opened = await openStore({
        stateDirectory,
        kinds: [TEST_KIND],
        clock: new TestClock(1000),
      });
      expect(opened.kind).toBe("success");
      if (opened.kind !== "success") {
        return;
      }
      try {
        expect(await modeOf(join(stateDirectory, "store.db"))).toBe(0o600);
        expect(await modeOf(join(stateDirectory, "store.db-wal"))).toBe(0o600);
        expect(await modeOf(join(stateDirectory, "store.owner"))).toBe(0o600);
      } finally {
        await opened.value.close();
      }
    } finally {
      process.umask(previousMask);
    }
  });
});

test("DAT-35: a second write keeps the mode and replaces the contents", async () => {
  await withTemporaryDirectory(async (directory) => {
    const previousMask = process.umask(0);
    try {
      const file = join(directory, "private.txt");
      const first = await writePrivateFile(file, "first");
      expect(first.kind).toBe("success");
      const second = await writePrivateFile(file, "second");
      expect(second.kind).toBe("success");

      expect(await readFile(file, "utf8")).toBe("second");
      expect(await modeOf(file)).toBe(0o600);
      expect(await readdir(directory)).toEqual([basename(file)]);
    } finally {
      process.umask(previousMask);
    }
  });
});

test("DAT-34: an absent file and an unreadable one are different", async () => {
  await withTemporaryDirectory(async (directory) => {
    const absent = await readPrivateFile(join(directory, "absent.txt"));
    expect(absent.kind).toBe("success");
    if (absent.kind === "success") {
      expect(absent.value.found).toBe(false);
    }

    const unreadable = await readPrivateFile(directory);
    expect(unreadable.kind).toBe("failure");
    if (unreadable.kind === "failure") {
      expect(unreadable.reason).toBe("not_readable");
    }
  });
});
