import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessDefinition } from "../../shared/harness-definition";
import { readHarnessFile } from "./harness-file";
import { writePrivateFile } from "./private-file";

async function withTemporaryDirectory(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-harness-file-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("DAT-36: a definition with each name of table 10 is accepted", async () => {
  await withTemporaryDirectory(async (directory) => {
    const definition: HarnessDefinition = {
      id: "alpha",
      name: "Alpha",
      about: "The alpha harness",
      npm: "alpha-harness@1.2.3",
      install: "bun add alpha-harness@1.2.3",
      bin: "alpha",
      args: ["--fast"],
      prompt: { via: "flag", flag: "--prompt" },
      resume: ["--continue"],
      modelFlag: "--model",
      switches: true,
      status: "generic",
      accounts: { alpha: { token: "one" } },
      secrets: ["ALPHA_SECRET"],
      credentials: ["/home/agent/.alpha/credential.json"],
      login: { method: "device" },
      signIn: { url: "https://login.example.test" },
      domains: ["login.example.test"],
      env: { ALPHA_HOME: "/home/agent/.alpha" },
      seed: { "/home/agent/seed.txt": "seed" },
      skills: "skills",
      skillRefresh: { days: 7 },
      memory: "MEMORY.md",
      answer: { args: ["--answer"], hosts: ["answer.example.test"], env: { ALPHA: "1" } },
    };
    const path = join(directory, "harnesses.json");
    const written = await writePrivateFile(path, JSON.stringify([definition]));
    expect(written.kind).toBe("success");

    const result = await readHarnessFile(path);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      return;
    }
    expect(result.value.definitions).toEqual([definition]);
    expect(result.value.refused).toEqual([]);
  });
});

test("DAT-36: a value of a wrong type refuses only that definition", async () => {
  await withTemporaryDirectory(async (directory) => {
    const path = join(directory, "harnesses.json");
    const written = await writePrivateFile(
      path,
      JSON.stringify([{ id: "a" }, { id: "b", args: "x" }]),
    );
    expect(written.kind).toBe("success");

    const result = await readHarnessFile(path);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      return;
    }
    expect(result.value.definitions).toHaveLength(1);
    expect(result.value.definitions[0]?.id).toBe("a");
    expect(result.value.refused).toHaveLength(1);
    expect(result.value.refused[0]).toMatchObject({ item: "b", element: "args" });
  });
});

test("DAT-36: a name that table 10 does not have is refused", async () => {
  await withTemporaryDirectory(async (directory) => {
    const path = join(directory, "harnesses.json");
    const written = await writePrivateFile(path, JSON.stringify([{ id: "a", binary: "x" }]));
    expect(written.kind).toBe("success");

    const result = await readHarnessFile(path);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      return;
    }
    expect(result.value.definitions).toEqual([]);
    expect(result.value.refused).toHaveLength(1);
    expect(result.value.refused[0]).toMatchObject({ item: "a", element: "binary" });
  });
});

test("DAT-36: an absent file is empty and an unreadable one is a failure", async () => {
  await withTemporaryDirectory(async (directory) => {
    const absent = await readHarnessFile(join(directory, "absent.json"));
    expect(absent.kind).toBe("success");
    if (absent.kind === "success") {
      expect(absent.value).toEqual({ definitions: [], refused: [] });
    }

    const unreadable = await readHarnessFile(directory);
    expect(unreadable.kind).toBe("failure");
    if (unreadable.kind === "failure") {
      expect(unreadable.reason).toBe("not_readable");
    }

    const path = join(directory, "harnesses.json");
    const written = await writePrivateFile(path, "{}");
    expect(written.kind).toBe("success");
    const notAList = await readHarnessFile(path);
    expect(notAList.kind).toBe("failure");
    if (notAList.kind === "failure") {
      expect(notAList.reason).toBe("not_a_list");
      expect(notAList.message).toBe("harnesses.json does not contain a JSON list");
    }
  });
});
