import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { systemClock } from "../../shared/clock";
import { success } from "../../shared/outcome";
import { makeExecEngine } from "../../testing/exec-engine";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { runProgram } from "../../testing/run-program";
import { controllerFiles } from "../data-model/controller-files";
import { updateRepositoryVolume } from "./repository-volume";

const HELPER_COMMAND = ["sh", "-c", "trap 'exit 0' TERM INT; sleep infinity & wait"];

function isErrno(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (isErrno(error, "ESRCH")) {
      return false;
    }
    if (isErrno(error, "EPERM")) {
      return true;
    }
    throw error;
  }
}

function commandOf(pid: number): string | undefined {
  try {
    return readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0").filter(Boolean).join(" ");
  } catch (error) {
    if (isErrno(error, "ENOENT") || isErrno(error, "ESRCH") || isErrno(error, "EACCES")) {
      return undefined;
    }
    throw error;
  }
}

function sleepInfinityChildren(parentPid: number): number[] {
  let children: string;
  try {
    children = readFileSync(`/proc/${parentPid}/task/${parentPid}/children`, "utf8");
  } catch (error) {
    if (isErrno(error, "ENOENT") || isErrno(error, "ESRCH")) {
      return [];
    }
    throw error;
  }
  const result: number[] = [];
  for (const word of children.split(/\s+/)) {
    if (!/^\d+$/.test(word)) {
      continue;
    }
    const pid = Number(word);
    if (commandOf(pid) === "sleep infinity") {
      result.push(pid);
    }
  }
  return result;
}

test("GIT-18: the repository volume helper command traps TERM", async () => {
  const root = await mkdtemp(join(tmpdir(), "manamurl-repository-volume-test-"));
  const bench = await makeLifecycleBench();
  let removeEngine: (() => Promise<void>) | undefined;
  try {
    const storedProject = bench.deps.projects.get(bench.projectId);
    if (!storedProject.found) {
      throw new Error("the bench project is absent");
    }
    const mirror = controllerFiles(bench.deps.dirs).mirror(bench.projectId);
    await mkdir(dirname(mirror), { recursive: true, mode: 0o700 });
    const cloned = await runProgram([
      "git",
      "clone",
      "--bare",
      "--quiet",
      storedProject.item.source,
      mirror,
    ]);
    if (cloned.kind !== "success" || cloned.value.exitCode !== 0) {
      throw new Error("the mirror was not cloned");
    }
    const target = join(root, "target");
    const initialized = await runProgram(["git", "init", "--bare", "--quiet", target]);
    if (initialized.kind !== "success" || initialized.value.exitCode !== 0) {
      throw new Error("the target repository was not made");
    }
    const helperName = "manamurl-helper-hhhhhhhhhh";
    const execEngine = await makeExecEngine({ [helperName]: { "/manamurl/repo": target } });
    removeEngine = execEngine.remove;
    bench.deps.ids = {
      randomId: (length: number) => "h".repeat(length),
      randomBytes: (count: number) => new Uint8Array(count),
    };
    const originalHostOf = bench.deps.hostOf;
    bench.deps.hostOf = (hostId) => {
      const result = originalHostOf(hostId);
      if (result.kind !== "success") {
        return result;
      }
      return success({ ...result.value, access: execEngine.engine });
    };
    const host = bench.deps.hostOf("local");
    expect(host.kind).toBe("success");
    if (host.kind !== "success") {
      throw new Error(host.message);
    }
    const updated = await updateRepositoryVolume(bench.deps, {
      projectId: bench.projectId,
      host: host.value,
      helperImage: "helper:test",
    });
    expect(updated.kind).toBe("success");

    const create = bench.engine.calls().find((call) => call[0] === "create");
    expect(create).toBeDefined();
    if (create === undefined) {
      return;
    }
    const imageIndex = create.indexOf("helper:test");
    expect(imageIndex).toBeGreaterThan(-1);
    const command = create.slice(imageIndex + 1);
    expect(command).toEqual(HELPER_COMMAND);
    expect(command[2]).toContain("trap 'exit 0' TERM INT");
  } finally {
    if (removeEngine !== undefined) {
      await removeEngine();
    }
    await bench.stop();
    await rm(root, { recursive: true, force: true });
  }
});

test("GIT-18: the repository volume helper command ends at once at SIGTERM", async () => {
  const child = Bun.spawn([...HELPER_COMMAND], {
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  let sleepPid: number | undefined;
  try {
    // This measures the real signal handling of a child process; its clock cannot be set.
    const findDeadline = systemClock.now() + 2000;
    while (sleepPid === undefined && systemClock.now() < findDeadline) {
      sleepPid = sleepInfinityChildren(child.pid)[0];
      if (sleepPid === undefined) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }
    expect(sleepPid).toBeDefined();

    let cancelTimer = () => {};
    const timeout = new Promise<{ kind: "timeout" }>((resolve) => {
      cancelTimer = systemClock.after(2000, () => resolve({ kind: "timeout" }));
    });
    const startedAt = systemClock.now();
    child.kill("SIGTERM");
    const ended = await Promise.race([
      child.exited.then((code) => ({ kind: "exit" as const, code })),
      timeout,
    ]);
    cancelTimer();
    expect(ended.kind).toBe("exit");
    if (ended.kind === "exit") {
      expect(ended.code).toBe(0);
    }
    expect(systemClock.now() - startedAt).toBeLessThan(2000);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
      await child.exited;
    }
    if (sleepPid !== undefined && isProcessAlive(sleepPid)) {
      // Outside a container the background sleep is not stopped when the shell exits.
      process.kill(sleepPid, "SIGKILL");
      while (isProcessAlive(sleepPid)) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }
  }
  expect(sleepPid).toBeDefined();
  if (sleepPid !== undefined) {
    expect(isProcessAlive(sleepPid)).toBe(false);
  }
});
