import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TestClock } from "../../testing/test-clock";
import { readAuthor } from "./author";

test("GIT-22: a configuration without an author omits the values", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-author-"));
  const previousDirectory = process.cwd();
  const previousConfigGlobal = process.env.GIT_CONFIG_GLOBAL;
  try {
    process.chdir(directory);
    process.env.GIT_CONFIG_GLOBAL = "/dev/null";
    const clock = new TestClock(0);
    expect(await readAuthor(clock)).toEqual({});

    const configPath = join(directory, "gitconfig");
    await writeFile(configPath, "[user]\n\tname = Ada\n");
    process.env.GIT_CONFIG_GLOBAL = configPath;
    expect(await readAuthor(clock)).toEqual({ authorName: "Ada" });
  } finally {
    if (previousConfigGlobal === undefined) {
      delete process.env.GIT_CONFIG_GLOBAL;
    } else {
      process.env.GIT_CONFIG_GLOBAL = previousConfigGlobal;
    }
    process.chdir(previousDirectory);
    await rm(directory, { recursive: true, force: true });
  }
});
