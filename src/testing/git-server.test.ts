import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../shared/clock";
import { makeGitRepository } from "./git-repository";
import { type GitServer, startGitServer } from "./git-server";
import { runProgram } from "./run-program";

async function waitUntil(condition: () => boolean, timeoutMs: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const cancel = systemClock.after(timeoutMs, () => {
      reject(new Error("wait timed out"));
    });
    const check = () => {
      if (condition()) {
        cancel();
        resolve();
        return;
      }
      setImmediate(check);
    };
    check();
  });
}

test("TST-9: the git server serves a real client", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-git-server-test-"));
  let server: GitServer | undefined;
  try {
    const origin = await makeGitRepository({ "a.txt": "hello\n" });
    if (origin.kind !== "success") {
      throw new Error(origin.message);
    }
    const root = join(base, "serving");
    await mkdir(root);
    await rename(origin.value.path, join(root, "origin"));
    server = await startGitServer(root);
    const url = server.url("origin");

    const cloneDirectory = join(base, "clone");
    const clone = await runProgram(["git", "clone", url, cloneDirectory]);
    expect(clone.kind).toBe("success");
    if (clone.kind === "success") {
      expect(clone.value.exitCode).toBe(0);
    }
    const head = await runProgram(["git", "-C", cloneDirectory, "rev-parse", "HEAD"]);
    expect(head.kind).toBe("success");
    if (head.kind === "success") {
      expect(head.value.exitCode).toBe(0);
      expect(head.value.stdout.trim()).toBe(origin.value.head);
    }

    server.setMode("refuse");
    const refused = await runProgram(["git", "clone", url, join(base, "refused")], {
      env: { GIT_TERMINAL_PROMPT: "0" },
    });
    expect(refused.kind).toBe("success");
    if (refused.kind === "success") {
      expect(refused.value.exitCode).toBe(128);
    }

    server.setMode("hang");
    const hangingClone = runProgram(["git", "clone", url, join(base, "hanging")]);
    await waitUntil(() => server?.hanging() === 1, 10000);
    expect(server.hanging()).toBe(1);
    await server.stop();
    server = undefined;
    const hangingResult = await hangingClone;
    expect(hangingResult.kind).toBe("success");
  } finally {
    if (server !== undefined) {
      await server.stop();
    }
    await rm(base, { recursive: true, force: true });
  }
});
