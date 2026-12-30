import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { systemClock } from "../../shared/clock";
import { systemIdSource } from "../../shared/id-source";
import { parseSecret, type Secret } from "../../shared/secret";
import { controllerFiles } from "../data-model/controller-files";
import { createSecretRegistry } from "../diagnostics/redact";
import { openPrivateValues } from "./private-values";
import { startController } from "./start-controller";

function makeSecret(): Secret {
  const parsed = parseSecret(randomBytes(18).toString("hex"));
  if (parsed.kind !== "success") {
    throw new Error("The random secret is empty.");
  }
  return parsed.value;
}

async function withTemporaryDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-private-values-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function allFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await allFiles(full)));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

async function filesWithValue(directory: string, value: string): Promise<string[]> {
  const needle = Buffer.from(value, "utf8");
  const found: string[] = [];
  for (const file of await allFiles(directory)) {
    const contents = await readFile(file);
    if (contents.includes(needle)) {
      found.push(relative(directory, file));
    }
  }
  return found.sort();
}

test("CMP-2: a secret is only in the private file of the configuration directory", async () => {
  await withTemporaryDirectory(async (home) => {
    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock: systemClock,
      ids: systemIdSource,
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      return;
    }
    const controller = started.value;
    try {
      const files = controllerFiles(controller.directories);
      const logins = openPrivateValues(files.loginFile, controller.registry);
      const keys = openPrivateValues(files.keyFile, controller.registry);
      const loginSecret = makeSecret();
      const keySecret = makeSecret();

      expect((await logins.set("login", loginSecret)).kind).toBe("success");
      expect((await keys.set("key", keySecret)).kind).toBe("success");

      controller.logger.log({
        level: "info",
        event: "test.private",
        message: "The two private values are logged.",
        cause: `${loginSecret.reveal()} ${keySecret.reveal()}`,
      });

      expect(await filesWithValue(home, loginSecret.reveal())).toEqual(["config/logins.json"]);
      expect(await filesWithValue(home, keySecret.reveal())).toEqual(["config/keys.json"]);
      expect((await stat(files.loginFile)).mode & 0o777).toBe(0o600);
      expect((await stat(files.keyFile)).mode & 0o777).toBe(0o600);
    } finally {
      await controller.stop();
    }
  });
});

test("CMP-2: a damaged file is not overwritten", async () => {
  await withTemporaryDirectory(async (directory) => {
    const path = join(directory, "logins.json");
    const damaged = '{"a":';
    await writeFile(path, damaged);
    const values = openPrivateValues(path, createSecretRegistry());
    const message = `${path} is not a JSON object of texts`;

    const got = await values.get("a");
    expect(got.kind).toBe("failure");
    if (got.kind === "failure") {
      expect(got.reason).toBe("damaged");
      expect(got.message).toBe(message);
    }

    const set = await values.set("a", makeSecret());
    expect(set.kind).toBe("failure");
    if (set.kind === "failure") {
      expect(set.reason).toBe("damaged");
    }

    const deleted = await values.delete("a");
    expect(deleted.kind).toBe("failure");
    if (deleted.kind === "failure") {
      expect(deleted.reason).toBe("damaged");
    }

    expect(await readFile(path, "utf8")).toBe(damaged);
  });
});

test("CMP-2: two changes at the same time keep the two values", async () => {
  await withTemporaryDirectory(async (directory) => {
    const path = join(directory, "logins.json");
    const values = openPrivateValues(path, createSecretRegistry());
    const firstSecret = makeSecret();
    const secondSecret = makeSecret();

    const first = values.set("first", firstSecret);
    const second = values.set("second", secondSecret);
    const results = await Promise.all([first, second]);
    expect(results[0]?.kind).toBe("success");
    expect(results[1]?.kind).toBe("success");

    const gotFirst = await values.get("first");
    expect(gotFirst.kind).toBe("success");
    if (gotFirst.kind === "success") {
      expect(gotFirst.value.found).toBe(true);
      if (gotFirst.value.found) {
        expect(gotFirst.value.item.equals(firstSecret)).toBe(true);
      }
    }

    const gotSecond = await values.get("second");
    expect(gotSecond.kind).toBe("success");
    if (gotSecond.kind === "success") {
      expect(gotSecond.value.found).toBe(true);
      if (gotSecond.value.found) {
        expect(gotSecond.value.item.equals(secondSecret)).toBe(true);
      }
    }
  });
});
