import { expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { isPublicAddress, listenOnFreePort } from "./free-port";
import { makeGitRepository } from "./git-repository";
import { runProgram } from "./run-program";
import { testConfiguration } from "./test-configuration";

test("TST-7: runProgram starts a real process", async () => {
  const result = await runProgram(["sh", "-c", "echo out; echo err >&2; exit 3"]);
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value.exitCode).toBe(3);
    expect(result.value.stdout.trim()).toBe("out");
    expect(result.value.stderr.trim()).toBe("err");
  }
});

test("TST-7: runProgram gives failure and unknown", async () => {
  const absent = await runProgram(["manamurl-no-such-program"]);
  expect(absent.kind).toBe("failure");
  if (absent.kind === "failure") {
    expect(absent.reason).toBe("not_found");
  }

  // This wait measures the real time limit of a child process; its clock cannot be set.
  const timedOut = await runProgram(["sleep", "5"], { timeoutMs: 100 });
  expect(timedOut.kind).toBe("unknown");
  if (timedOut.kind === "unknown") {
    expect(timedOut.cause).toBe("timeout");
  }
});

test("TST-8: makeGitRepository makes a real repository", async () => {
  const result = await makeGitRepository({
    "a.txt": "one\n",
    "dir/b.txt": "two\n",
  });
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    return;
  }
  try {
    const log = await runProgram(["git", "-C", result.value.path, "log", "--format=%H"]);
    expect(log.kind).toBe("success");
    if (log.kind === "success") {
      expect(log.value.stdout.trim()).toBe(result.value.head);
    }

    const status = await runProgram(["git", "-C", result.value.path, "status", "--porcelain"]);
    expect(status.kind).toBe("success");
    if (status.kind === "success") {
      expect(status.value.stdout).toBe("");
    }
  } finally {
    rmSync(result.value.path, { recursive: true, force: true });
  }
});

test("TST-9: listenOnFreePort opens a real socket", async () => {
  const listener = await listenOnFreePort();
  try {
    const socket = await Bun.connect({
      hostname: "127.0.0.1",
      port: listener.port,
      socket: {
        data() {
          return;
        },
      },
    });
    socket.close();
  } finally {
    await listener.close();
  }

  await expect(
    Bun.connect({
      hostname: "127.0.0.1",
      port: listener.port,
      socket: {
        data() {
          return;
        },
      },
    }),
  ).rejects.toThrow();
});

test("TST-4: the test configuration has no public address", async () => {
  expect(isPublicAddress(testConfiguration.build.registry)).toBe(false);
  expect(testConfiguration.modelCatalog).toBe("off");
  expect(isPublicAddress("https://example.com/")).toBe(true);
});
