import { expect, test } from "bun:test";
import { mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Bug } from "../../shared/bug";
import { type Outcome, success } from "../../shared/outcome";
import { directoryLines, networkOffer } from "../../shared/project-view";
import { makeGitRepository } from "../../testing/git-repository";
import { type GitServer, startGitServer } from "../../testing/git-server";
import { testProjectDeps } from "../../testing/project-deps";
import { runProgram } from "../../testing/run-program";
import { controllerFiles } from "../data-model/controller-files";
import { listBranches } from "../git-flow/mirror";
import {
  CHANGING_METHODS,
  createProjectService,
  type ProjectService,
  type ProjectServiceDeps,
} from "./project-service";

type Bench = {
  readonly deps: ProjectServiceDeps;
  readonly server: GitServer;
  readonly root: string;
  readonly home: string;
};

async function withBench(
  run: (bench: Bench) => Promise<void>,
  change?: Partial<ProjectServiceDeps>,
): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), "manamurl-project-service-home-"));
  const root = await mkdtemp(join(tmpdir(), "manamurl-project-service-root-"));
  const deps = await testProjectDeps(home, change);
  const server = await startGitServer(root);
  try {
    await run({ deps, server, root, home });
  } finally {
    await server.stop();
    await rm(home, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
}

async function runGitAt(cwd: string, args: string[]): Promise<void> {
  const result = await runProgram(["git", "-C", cwd, ...args]);
  if (result.kind !== "success") {
    throw new Bug(`git helper failed: ${result.message}`);
  }
  if (result.value.exitCode !== 0) {
    throw new Bug(`git ${args.join(" ")} failed: ${result.value.stderr}`);
  }
}

async function placeRepository(
  root: string,
  name: string,
  files: Record<string, string> = { "README.md": "shop\n" },
): Promise<string> {
  const made = await makeGitRepository(files);
  if (made.kind !== "success") {
    throw new Bug(`repository was not made: ${made.message}`);
  }
  const path = join(root, name);
  await mkdir(dirname(path), { recursive: true });
  await rename(made.value.path, path);
  return path;
}

async function waitForHang(server: GitServer): Promise<void> {
  let turns = 0;
  while (server.hanging() !== 1) {
    turns += 1;
    if (turns > 100000) {
      throw new Bug("the git server did not hang");
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

function mirrorParentOf(deps: ProjectServiceDeps): string {
  return dirname(controllerFiles(deps.directories).mirror("placeholder"));
}

test("PRJ-4: the record comes after the mirror", async () => {
  await withBench(async ({ deps, server, root }) => {
    const path = await placeRepository(root, "a/shop");
    await runGitAt(path, ["branch", "dev"]);
    const service = createProjectService(deps);

    server.setMode("hang");
    const abort = new AbortController();
    const pending = service.add({ kind: "person" }, { source: server.url("a/shop") }, abort.signal);
    await waitForHang(server);
    expect(deps.records.list()).toEqual([]);
    abort.abort();
    const aborted = await pending;
    expect(aborted.kind).toBe("unknown");
    if (aborted.kind === "unknown") {
      expect(aborted.cause).toBe("interrupted");
    }
    expect(await readdir(mirrorParentOf(deps))).toEqual([]);

    server.setMode("normal");
    const added = await service.add({ kind: "person" }, { source: server.url("a/shop") });
    expect(added.kind).toBe("success");
    if (added.kind !== "success") {
      return;
    }
    const mirror = controllerFiles(deps.directories).mirror(added.value.id);
    const branches = await listBranches(deps.clock, mirror);
    expect(branches.kind).toBe("success");
    if (branches.kind === "success") {
      expect(branches.value.map((branch) => branch.name).sort()).toEqual(["dev", "main"]);
    }
    expect(added.value.refreshedAt).toBe(deps.clock.now());
  });
});

test("PRJ-5: a failed first copy leaves nothing", async () => {
  await withBench(async ({ deps, server, root }) => {
    await placeRepository(root, "a/shop");
    const service = createProjectService(deps);

    server.setMode("cut");
    const result = await service.add({ kind: "person" }, { source: server.url("a/shop") });
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.externalText ?? "").toContain("RPC failed");
    }
    expect(deps.records.list()).toEqual([]);
    expect(await readdir(mirrorParentOf(deps))).toEqual([]);
  });
});

test("PRJ-6: an absent default branch gives a question", async () => {
  await withBench(async ({ deps, server, root }) => {
    const path = await placeRepository(root, "a/detached");
    await runGitAt(path, ["branch", "dev"]);
    await runGitAt(path, ["checkout", "--detach", "HEAD"]);
    const service = createProjectService(deps);

    const asked = await service.add({ kind: "person" }, { source: server.url("a/detached") });
    expect(asked.kind).toBe("failure");
    if (asked.kind === "failure") {
      expect(asked.reason).toBe("main_branch_needed");
      expect(asked.message).toContain("dev, main");
    }
    expect(deps.records.list()).toEqual([]);

    const added = await service.add(
      { kind: "person" },
      { source: server.url("a/detached"), mainBranch: "dev" },
    );
    expect(added.kind).toBe("success");
    if (added.kind === "success") {
      expect(added.value.settings.mainBranch).toBe("dev");
    }
  });
});

test("PRJ-56: an origin without a commit is refused", async () => {
  await withBench(async ({ deps, server, root }) => {
    const path = join(root, "a/empty");
    await mkdir(path, { recursive: true });
    await runGitAt(path, ["init", "-b", "main"]);
    const service = createProjectService(deps);

    const result = await service.add({ kind: "person" }, { source: server.url("a/empty") });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("no_commit");
      expect(result.message).toContain("Make the first commit");
    }
    expect(deps.records.list()).toEqual([]);
  });
});

test("PRJ-7 PRJ-8: two additions at the same time get two names", async () => {
  await withBench(async ({ deps, root }) => {
    const first = await placeRepository(root, "a/shop");
    const second = await placeRepository(root, "b/shop");
    const service = createProjectService(deps);

    const results = await Promise.all([
      service.add({ kind: "person" }, { source: first }),
      service.add({ kind: "person" }, { source: second }),
    ]);
    const names: string[] = [];
    for (const result of results) {
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        names.push(result.value.name);
      }
    }
    expect(names.sort()).toEqual(["shop", "shop-2"]);
    expect((await readdir(mirrorParentOf(deps))).length).toBe(2);

    const named = await Promise.all([
      service.add({ kind: "person" }, { source: first, name: "x" }),
      service.add({ kind: "person" }, { source: second, name: "x" }),
    ]);
    let successes = 0;
    let inUse = 0;
    for (const result of named) {
      if (result.kind === "success") {
        successes += 1;
      } else if (result.kind === "failure" && result.reason === "name_in_use") {
        inUse += 1;
      }
    }
    expect(successes).toBe(1);
    expect(inUse).toBe(1);
    expect((await readdir(mirrorParentOf(deps))).length).toBe(3);
  });
});

async function mirrorEntriesIfPresent(deps: ProjectServiceDeps): Promise<string[]> {
  try {
    return await readdir(mirrorParentOf(deps));
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return [];
    }
    throw error;
  }
}

test("PRJ-10: one bad value refuses the command", async () => {
  await withBench(async ({ deps, root }) => {
    const path = await placeRepository(root, "a/shop");
    const service = createProjectService(deps);
    const added = await service.add({ kind: "person" }, { source: path });
    expect(added.kind).toBe("success");
    if (added.kind !== "success") {
      return;
    }
    const before = deps.records.get(added.value.id);
    expect(before.found).toBe(true);
    if (!before.found) {
      return;
    }

    const refused = await service.set({ kind: "person" }, added.value.id, {
      cpus: 2,
      memoryMb: "4g",
    });
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("not_permitted");
    }

    const after = deps.records.get(added.value.id);
    expect(after.found).toBe(true);
    if (after.found) {
      expect(after.item.settings).toEqual(before.item.settings);
      expect("cpus" in after.item.settings).toBe(false);
    }
  });
});

test("PRJ-16: an empty value gives the default", async () => {
  await withBench(async ({ deps, root }) => {
    const path = await placeRepository(root, "a/shop");
    await runGitAt(path, ["branch", "dev"]);
    const service = createProjectService(deps);
    const added = await service.add({ kind: "person" }, { source: path });
    expect(added.kind).toBe("success");
    if (added.kind !== "success") {
      return;
    }

    const setValues = await service.set({ kind: "person" }, added.value.id, {
      memoryMb: 2048,
      setup: "bun install",
    });
    expect(setValues.kind).toBe("success");
    if (setValues.kind === "success") {
      expect(setValues.value.settings.memoryMb).toBe(2048);
      expect(setValues.value.settings.setup).toBe("bun install");
    }

    const empty = await service.set({ kind: "person" }, added.value.id, {
      memoryMb: null,
      setup: "",
    });
    expect(empty.kind).toBe("success");
    if (empty.kind === "success") {
      expect("memoryMb" in empty.value.settings).toBe(false);
      expect("setup" in empty.value.settings).toBe(false);
    }

    const dev = await service.set({ kind: "person" }, added.value.id, { mainBranch: "dev" });
    expect(dev.kind).toBe("success");
    if (dev.kind === "success") {
      expect(dev.value.settings.mainBranch).toBe("dev");
    }
    const defaultBranch = await service.set({ kind: "person" }, added.value.id, { mainBranch: "" });
    expect(defaultBranch.kind).toBe("success");
    if (defaultBranch.kind === "success") {
      expect(defaultBranch.value.settings.mainBranch).toBe("main");
    }
  });
});

test("PRJ-9: an absent host and an absent branch are refused", async () => {
  await withBench(async ({ deps, root }) => {
    const path = await placeRepository(root, "a/shop");
    const service = createProjectService(deps);
    const added = await service.add({ kind: "person" }, { source: path });
    expect(added.kind).toBe("success");
    if (added.kind !== "success") {
      return;
    }

    const absentHost = await service.set({ kind: "person" }, added.value.id, {
      host: "aaaaaaaaaa",
    });
    expect(absentHost.kind).toBe("failure");
    if (absentHost.kind === "failure") {
      expect(absentHost.reason).toBe("not_permitted");
    }

    const absentBranch = await service.set({ kind: "person" }, added.value.id, {
      mainBranch: "nope",
    });
    expect(absentBranch.kind).toBe("failure");
    if (absentBranch.kind === "failure") {
      expect(absentBranch.reason).toBe("not_permitted");
    }

    const local = await service.set({ kind: "person" }, added.value.id, { host: "local" });
    expect(local.kind).toBe("success");
  });
});

test("PRJ-15: a new harness sets the model to its default", async () => {
  await withBench(async ({ deps, root }) => {
    const path = await placeRepository(root, "a/shop");
    const service = createProjectService(deps);
    const added = await service.add({ kind: "person" }, { source: path });
    expect(added.kind).toBe("success");
    if (added.kind !== "success") {
      return;
    }

    const seeded = await deps.records.update(added.value.id, (old) =>
      success({
        ...old,
        settings: { ...old.settings, harness: "scripted", model: "m1" },
      }),
    );
    expect(seeded.kind).toBe("success");

    const changedHarness = await service.set({ kind: "person" }, added.value.id, {
      harness: "claude",
    });
    expect(changedHarness.kind).toBe("success");
    if (changedHarness.kind === "success") {
      expect("model" in changedHarness.value.settings).toBe(false);
    }

    const withModel = await service.set({ kind: "person" }, added.value.id, {
      harness: "claude",
      model: "m2",
    });
    expect(withModel.kind).toBe("success");
    if (withModel.kind === "success") {
      expect(withModel.value.settings.model).toBe("m2");
    }
  });
});

test("PRJ-10: an addition with a bad setting copies nothing", async () => {
  await withBench(async ({ deps, root }) => {
    const path = await placeRepository(root, "a/shop");
    const service = createProjectService(deps);

    const refused = await service.add(
      { kind: "person" },
      { source: path, settings: { networkMode: "all" } },
    );
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("not_permitted");
    }
    expect(deps.records.list()).toEqual([]);
    expect(await mirrorEntriesIfPresent(deps)).toEqual([]);

    const added = await service.add(
      { kind: "person" },
      { source: path, settings: { networkMode: "allowlist" } },
    );
    expect(added.kind).toBe("success");
    if (added.kind === "success") {
      expect(added.value.settings.networkMode).toBe("allowlist");
    }
  });
});

test("PRJ-19: an agent changes no setting", async () => {
  await withBench(async ({ deps, root }) => {
    const path = await placeRepository(root, "a/shop");
    const service = createProjectService(deps);
    const added = await service.add({ kind: "person" }, { source: path });
    expect(added.kind).toBe("success");
    if (added.kind !== "success") {
      return;
    }
    const agent = { kind: "agent", workspaceId: "aaaaaaaaaa" } as const;
    const calls: Record<keyof ProjectService, () => Promise<Outcome<unknown, string>>> = {
      add: () => service.add(agent, { source: path }),
      set: () => service.set(agent, added.value.id, { harness: "claude" }),
      setSource: () => service.setSource(agent, added.value.id, path),
      updateImage: () => service.updateImage(agent, added.value.id),
      knownValues: () => service.knownValues(added.value.id),
      problems: () => service.problems(added.value.id),
      preview: () => service.preview(path),
    };
    const recordsBefore = deps.records.list();
    const mirrorsBefore = await readdir(mirrorParentOf(deps));

    for (const [name, changes] of Object.entries(CHANGING_METHODS)) {
      if (!changes) {
        continue;
      }
      const result = await calls[name as keyof ProjectService]();
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("person_only");
      }
    }

    expect(deps.records.list()).toEqual(recordsBefore);
    expect(await readdir(mirrorParentOf(deps))).toEqual(mirrorsBefore);
  });
});

test("GIT-51 GIT-52: a directory shows its branches before the addition", async () => {
  await withBench(async ({ deps, root }) => {
    const path = await placeRepository(root, "a/shop");
    await runGitAt(path, ["branch", "dev"]);
    await runGitAt(path, ["branch", "x"]);
    const service = createProjectService(deps);

    const preview = await service.preview(path);
    expect(preview.kind).toBe("success");
    if (preview.kind !== "success") {
      return;
    }
    expect([...preview.value.branches].sort()).toEqual(["dev", "main", "x"]);
    expect(preview.value.fromDirectory).toBe(true);
    expect(directoryLines(preview.value.branches)).toHaveLength(4);
    expect(deps.records.list()).toEqual([]);
    expect(await mirrorEntriesIfPresent(deps)).toEqual([]);
  });
});

test("PRJ-51: the preview has the destinations of the allowlist", async () => {
  await withBench(
    async ({ deps, root }) => {
      const path = await placeRepository(root, "a/shop");
      const service = createProjectService(deps);

      const preview = await service.preview(path);
      expect(preview.kind).toBe("success");
      if (preview.kind !== "success") {
        return;
      }
      const allowlist = preview.value.allowlist;
      expect(allowlist.slice(0, 2)).toEqual(["api.example", "pypi.org"]);
      expect(allowlist).toHaveLength(9);
      expect(allowlist.filter((name) => name === "pypi.org")).toHaveLength(1);
      expect(networkOffer(allowlist)[1]?.destinations).toEqual(allowlist);
    },
    { harnessDestinations: () => ["api.example", "pypi.org"] },
  );
});
