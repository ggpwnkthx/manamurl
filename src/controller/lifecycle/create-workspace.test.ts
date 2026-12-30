import { expect, test } from "bun:test";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertNever } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import { known } from "../../shared/known";
import { success } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import { runProgram } from "../../testing/run-program";
import { controllerFiles } from "../data-model/controller-files";
import { makeMirror } from "../git-flow/mirror";
import type { HostFacts } from "../hosts/examination";
import { createWorkspace } from "./create-workspace";
import type { LifecycleDeps } from "./start";

async function git(path: string, args: string[]): Promise<string> {
  const result = await runProgram(["git", "-C", path, ...args]);
  switch (result.kind) {
    case "success": {
      if (result.value.exitCode !== 0) {
        throw new Error(`git ${args.join(" ")} failed: ${result.value.stderr}`);
      }
      return result.value.stdout.trim();
    }
    case "failure":
      throw new Error(result.message);
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

function makeIds(): IdSource {
  let next = 0;
  return {
    randomId(length) {
      const value = next;
      next += 1;
      return value.toString(36).padStart(length, "0").slice(-length);
    },
    randomBytes(count) {
      const value = next;
      next += 1;
      const bytes = new Uint8Array(count);
      let remaining = value;
      for (let index = 0; index < count; index++) {
        bytes[index] = remaining % 256;
        remaining = Math.floor(remaining / 256);
      }
      return bytes;
    },
  };
}

function depsWithHostFacts(bench: LifecycleBench): LifecycleDeps {
  const base = bench.deps;
  const ids = makeIds();
  const at = bench.clock.now();
  const facts: HostFacts = {
    engine: {
      kind: "podman",
      version: known("5.7.0", at),
      rootless: known(true, at),
      userNamespace: known(true, at),
      seccomp: known(true, at),
      apparmor: known(false, at),
      selinux: known(false, at),
      volumeLocation: known("/tmp/volumes", at),
      remoteClient: known(false, at),
    },
    system: {
      processor: known("x86_64", at),
      processors: known(4, at),
      memoryBytes: known(8_000_000_000, at),
      system: known("linux 6", at),
      podmanAppArmorProfile: known(false, at),
      maxUserNamespaces: known(1000, at),
      tunDevice: known("open", at),
      fuseDevice: known("open", at),
      kernelSeccomp: known(true, at),
      appArmorRestrictsUserNamespaces: known("no", at),
      endsProcessesAtLogout: known(false, at),
    },
    mark: known("host-mark", at),
    at,
  };
  return {
    ...base,
    ids,
    hostOf(hostId) {
      const result = base.hostOf(hostId);
      switch (result.kind) {
        case "success": {
          const host = result.value;
          return success({
            ...host,
            status: () => ({ ...host.status(), facts }),
          });
        }
        case "failure":
        case "unknown":
          return result;
        default:
          return assertNever(result);
      }
    },
  };
}

async function originPath(bench: LifecycleBench): Promise<string> {
  const storedProject = bench.deps.projects.get(bench.projectId);
  if (!storedProject.found) {
    throw new Error(`There is no project ${bench.projectId}.`);
  }
  return storedProject.item.source;
}

async function addCommit(origin: string, name: string): Promise<string> {
  await writeFile(join(origin, name), `${name}\n`);
  await git(origin, ["add", "-A"]);
  await git(origin, ["commit", "-m", `add ${name}`]);
  return await git(origin, ["rev-parse", "HEAD"]);
}

async function ensureMirror(bench: LifecycleBench): Promise<string> {
  const mirror = controllerFiles(bench.deps.dirs).mirror(bench.projectId);
  await mkdir(dirname(mirror), { recursive: true });
  const origin = await originPath(bench);
  const made = await makeMirror(bench.clock, mirror, origin);
  if (made.kind !== "success") {
    throw new Error(made.message);
  }
  return mirror;
}

test("GIT-1: the refresh comes before the record", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  try {
    await ensureMirror(bench);
    const origin = await originPath(bench);
    const newHead = await addCommit(origin, "second.txt");
    const result = await createWorkspace(depsWithHostFacts(bench), {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "Fix it",
    });
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const record = bench.read(result.value.workspaceId);
    expect(record.baseCommit).toBe(newHead);
  } finally {
    await bench.stop();
  }
});

test("GIT-1: a branch that the mirror does not have makes no record", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  try {
    await ensureMirror(bench);
    const result = await createWorkspace(depsWithHostFacts(bench), {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "Fix it",
      branch: "absent",
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("no_base_commit");
    }
    expect(bench.deps.store.list(workspaceKind).length).toBe(0);
    expect(bench.engine.calls()).toEqual([]);
  } finally {
    await bench.stop();
  }
});

test("GIT-5: the mirror keeps the base commit", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  try {
    const mirror = await ensureMirror(bench);
    const result = await createWorkspace(depsWithHostFacts(bench), {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "Fix it",
    });
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const workspaceId = result.value.workspaceId;
    const record = bench.read(workspaceId);
    const kept = await git(mirror, ["rev-parse", `refs/manamurl/${workspaceId}/base`]);
    expect(kept).toBe(record.baseCommit);
  } finally {
    await bench.stop();
  }
});

test("GIT-5: a second workspace with the same prompt gets its own name", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  try {
    await ensureMirror(bench);
    const deps = depsWithHostFacts(bench);
    const first = await createWorkspace(deps, {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "Fix it",
    });
    const second = await createWorkspace(deps, {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "Fix it",
    });
    expect(first.kind).toBe("success");
    expect(second.kind).toBe("success");
    if (first.kind !== "success" || second.kind !== "success") {
      throw new Error("a workspace was not created");
    }
    const firstRecord = bench.read(first.value.workspaceId);
    const secondRecord = bench.read(second.value.workspaceId);
    expect(firstRecord.name).toBe("fix-it");
    expect(secondRecord.name).toBe("fix-it-2");
    expect(firstRecord.branch).toBe("manamurl/fix-it");
    expect(secondRecord.branch).toBe("manamurl/fix-it-2");
  } finally {
    await bench.stop();
  }
});

test("GIT-5: a given commit is the base", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  try {
    const mirror = await ensureMirror(bench);
    const origin = await originPath(bench);
    const firstCommit = await git(origin, ["rev-parse", "HEAD"]);
    await addCommit(origin, "second.txt");
    const refreshed = await bench.deps.refresher.refresh(bench.projectId);
    expect(refreshed.kind).toBe("success");

    const result = await createWorkspace(depsWithHostFacts(bench), {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "Fix it",
      base: firstCommit,
    });
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const workspaceId = result.value.workspaceId;
    const record = bench.read(workspaceId);
    expect(record.baseCommit).toBe(firstCommit);
    const kept = await git(mirror, ["rev-parse", `refs/manamurl/${workspaceId}/base`]);
    expect(kept).toBe(firstCommit);

    const before = bench.deps.store.list(workspaceKind).length;
    const absent = await createWorkspace(depsWithHostFacts(bench), {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "Another",
      base: "0".repeat(40),
    });
    expect(absent.kind).toBe("failure");
    if (absent.kind === "failure") {
      expect(absent.reason).toBe("no_base_commit");
    }
    expect(bench.deps.store.list(workspaceKind).length).toBe(before);

    const option = await createWorkspace(depsWithHostFacts(bench), {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "Another",
      base: "--batch-all-objects",
    });
    expect(option.kind).toBe("failure");
    if (option.kind === "failure") {
      expect(option.reason).toBe("no_base_commit");
    }
    expect(bench.deps.store.list(workspaceKind).length).toBe(before);
  } finally {
    await bench.stop();
  }
});
