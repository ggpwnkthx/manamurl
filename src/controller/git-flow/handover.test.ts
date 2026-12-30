import { afterAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { assertNever } from "../../shared/bug";
import { success } from "../../shared/outcome";
import { makeExecEngine } from "../../testing/exec-engine";
import { makeGitRepository } from "../../testing/git-repository";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import { runProgram } from "../../testing/run-program";
import { controllerFiles } from "../data-model/controller-files";
import { workspaceNames } from "../data-model/object-names";
import type { EngineAccess } from "../engine-results/engine";
import type { LifecycleDeps } from "../lifecycle/start";
import { handOver } from "./handover";
import { workspaceRef } from "./workspace-refs";

const cleanupPaths: string[] = [];
const cleanupEngines: Array<() => Promise<void>> = [];

async function git(directory: string, arguments_: string[]): Promise<string> {
  const result = await runProgram(["git", "-C", directory, ...arguments_]);
  switch (result.kind) {
    case "success":
      if (result.value.exitCode !== 0) {
        throw new Error(`git ${arguments_.join(" ")} failed: ${result.value.stderr}`);
      }
      return result.value.stdout.trim();
    case "failure":
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

async function hasCommit(directory: string, commit: string): Promise<boolean> {
  const result = await runProgram(["git", "-C", directory, "cat-file", "-e", commit]);
  switch (result.kind) {
    case "success":
      return result.value.exitCode === 0;
    case "failure":
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

async function makeBare(root: string, name: string): Promise<string> {
  const path = join(root, name);
  await git(root, ["init", "--bare", "--quiet", path]);
  return path;
}

function depsWithEngine(bench: LifecycleBench, access: EngineAccess): LifecycleDeps {
  const base = bench.deps;
  return {
    ...base,
    hostOf(hostId) {
      const result = base.hostOf(hostId);
      switch (result.kind) {
        case "success":
          return success({ ...result.value, access });
        case "failure":
        case "unknown":
          return result;
        default:
          return assertNever(result);
      }
    },
  };
}

async function prepareMirror(
  bench: LifecycleBench,
  senderId: string,
): Promise<{ origin: string; mirror: string; commit: string }> {
  const made = await makeGitRepository({ "a.txt": "a\n" });
  if (made.kind !== "success") {
    throw new Error(made.message);
  }
  const origin = made.value;
  cleanupPaths.push(origin.path);
  const mirror = controllerFiles(bench.deps.dirs).mirror(bench.projectId);
  await mkdir(dirname(mirror), { recursive: true });
  await git(bench.directory, ["init", "--bare", "--quiet", mirror]);
  await git(origin.path, [
    "push",
    "--quiet",
    mirror,
    `${origin.head}:${workspaceRef(senderId, "head")}`,
  ]);
  return { origin: origin.path, mirror, commit: origin.head };
}

afterAll(async () => {
  for (const remove of cleanupEngines) {
    await remove();
  }
  for (const path of cleanupPaths) {
    await rm(path, { recursive: true, force: true });
  }
  cleanupPaths.length = 0;
  cleanupEngines.length = 0;
});

test("GIT-19: only the receiver gets the commits", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  const root = await mkdtemp(join(tmpdir(), "manamurl-handover-"));
  cleanupPaths.push(root);
  try {
    const senderId = await bench.addWorkspace();
    const receiverId = await bench.addWorkspace();
    const prepared = await prepareMirror(bench, senderId);
    const senderDirectory = await makeBare(root, "sender");
    const receiverDirectory = await makeBare(root, "receiver");
    const repositoryDirectory = await makeBare(root, "repository");
    const made = await makeExecEngine({
      [workspaceNames(senderId).main]: { "/workspace": senderDirectory },
      [workspaceNames(receiverId).main]: {
        "/workspace": receiverDirectory,
        "/manamurl/repo": repositoryDirectory,
      },
    });
    cleanupEngines.push(made.remove);
    const result = await handOver(
      depsWithEngine(bench, made.engine),
      { kind: "person" },
      senderId,
      receiverId,
    );
    expect(result).toEqual({
      kind: "success",
      value: {
        reference: `refs/remotes/manamurl/${bench.read(senderId).name}`,
        commit: prepared.commit,
      },
    });
    expect(await hasCommit(receiverDirectory, prepared.commit)).toBe(true);
    expect(await hasCommit(repositoryDirectory, prepared.commit)).toBe(false);
    expect(await hasCommit(senderDirectory, prepared.commit)).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("GIT-20: an agent without a relation is refused", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  const root = await mkdtemp(join(tmpdir(), "manamurl-handover-"));
  cleanupPaths.push(root);
  try {
    const senderId = await bench.addWorkspace();
    const receiverId = await bench.addWorkspace();
    const agentId = await bench.addWorkspace();
    const receiverDirectory = await makeBare(root, "receiver");
    const made = await makeExecEngine({
      [workspaceNames(receiverId).main]: { "/workspace": receiverDirectory },
    });
    cleanupEngines.push(made.remove);
    const result = await handOver(
      depsWithEngine(bench, made.engine),
      { kind: "agent", workspaceId: agentId },
      senderId,
      receiverId,
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("no_relation");
    }
    expect(made.calls()).toEqual([]);
  } finally {
    await bench.stop();
  }
});

test("GIT-20: the person, the parent and the orchestrator can hand over", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  const root = await mkdtemp(join(tmpdir(), "manamurl-handover-"));
  cleanupPaths.push(root);
  try {
    const parentId = await bench.addWorkspace();
    const senderId = await bench.addWorkspace({ role: "task", parentId });
    const receiverId = await bench.addWorkspace({ role: "task", parentId });
    const orchestratorId = await bench.addWorkspace({ role: "orchestrator" });
    const parentOnlyId = await bench.addWorkspace();
    const otherSenderId = await bench.addWorkspace({ role: "task", parentId: parentOnlyId });
    const prepared = await prepareMirror(bench, senderId);
    const receiverDirectory = await makeBare(root, "receiver");
    const made = await makeExecEngine({
      [workspaceNames(receiverId).main]: { "/workspace": receiverDirectory },
    });
    cleanupEngines.push(made.remove);
    const deps = depsWithEngine(bench, made.engine);
    const reference = `refs/remotes/manamurl/${bench.read(senderId).name}`;

    const person = await handOver(deps, { kind: "person" }, senderId, receiverId);
    expect(person).toEqual({
      kind: "success",
      value: { reference, commit: prepared.commit },
    });

    const parent = await handOver(
      deps,
      { kind: "agent", workspaceId: parentId },
      senderId,
      receiverId,
    );
    expect(parent).toEqual({
      kind: "success",
      value: { reference, commit: prepared.commit },
    });

    const orchestrator = await handOver(
      deps,
      { kind: "agent", workspaceId: orchestratorId },
      senderId,
      receiverId,
    );
    expect(orchestrator).toEqual({
      kind: "success",
      value: { reference, commit: prepared.commit },
    });

    const parentOnly = await handOver(
      deps,
      { kind: "agent", workspaceId: parentOnlyId },
      otherSenderId,
      receiverId,
    );
    expect(parentOnly.kind).toBe("failure");
    if (parentOnly.kind === "failure") {
      expect(parentOnly.reason).toBe("no_relation");
    }
  } finally {
    await bench.stop();
  }
});

test("GIT-19: a lost answer is examined", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  const root = await mkdtemp(join(tmpdir(), "manamurl-handover-"));
  cleanupPaths.push(root);
  try {
    const senderId = await bench.addWorkspace();
    const receiverId = await bench.addWorkspace();
    const secondReceiverId = await bench.addWorkspace();
    const prepared = await prepareMirror(bench, senderId);
    const receiverDirectory = await makeBare(root, "receiver");
    const secondReceiverDirectory = await makeBare(root, "second-receiver");
    const made = await makeExecEngine({
      [workspaceNames(receiverId).main]: { "/workspace": receiverDirectory },
      [workspaceNames(secondReceiverId).main]: { "/workspace": secondReceiverDirectory },
    });
    cleanupEngines.push(made.remove);
    const deps = depsWithEngine(bench, made.engine);

    made.loseNext("after");
    const first = await handOver(deps, { kind: "person" }, senderId, receiverId);
    expect(first.kind).toBe("success");

    made.loseNext("before");
    const second = await handOver(deps, { kind: "person" }, senderId, secondReceiverId);
    expect(second.kind).toBe("unknown");
    expect(await hasCommit(secondReceiverDirectory, prepared.commit)).toBe(false);
  } finally {
    await bench.stop();
  }
});
