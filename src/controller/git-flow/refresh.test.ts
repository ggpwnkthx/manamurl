import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Bug } from "../../shared/bug";
import { systemClock } from "../../shared/clock";
import { success } from "../../shared/outcome";
import { makeGitRepository } from "../../testing/git-repository";
import { type GitServer, startGitServer } from "../../testing/git-server";
import { testProjectDeps } from "../../testing/project-deps";
import { runProgram } from "../../testing/run-program";
import { TestClock } from "../../testing/test-clock";
import { controllerFiles } from "../data-model/controller-files";
import { listBranches, makeMirror } from "./mirror";
import { createRefresher, type Refresher, type RefresherDeps } from "./refresh";

type Bench = {
  readonly deps: RefresherDeps;
  readonly clock: TestClock;
  readonly server: GitServer;
  readonly path: string;
  readonly projectId: string;
  readonly mirror: string;
  readonly initialHead: string;
  readonly refreshedAt: number;
};

async function withBench(run: (bench: Bench) => Promise<void>): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), "manamurl-refresh-home-"));
  const root = await mkdtemp(join(tmpdir(), "manamurl-refresh-root-"));
  const clock = new TestClock(1_000_000);
  const deps = await testProjectDeps(home, { clock });
  const made = await makeGitRepository({ "a.txt": "a\n" });
  if (made.kind !== "success") {
    throw new Bug(`repository was not made: ${made.message}`);
  }
  const path = join(root, "origin");
  await rename(made.value.path, path);
  const server = await startGitServer(root);
  try {
    const projectId = "projecta";
    const added = await deps.records.add(projectId, () =>
      success({
        name: "shop",
        source: server.url("origin"),
        settings: { mainBranch: "main" },
        approvedAddresses: [],
        refreshedAt: clock.now(),
      }),
    );
    if (added.kind !== "success") {
      throw new Bug(`project was not added: ${added.kind}`);
    }
    const mirror = controllerFiles(deps.directories).mirror(projectId);
    await mkdir(dirname(mirror), { recursive: true, mode: 0o700 });
    const mirrored = await makeMirror(clock, mirror, server.url("origin"));
    if (mirrored.kind !== "success") {
      throw new Bug(`mirror was not made: ${mirrored.kind}`);
    }
    const refreshedAt = clock.now();
    await run({
      deps: {
        clock: deps.clock,
        records: deps.records,
        directories: deps.directories,
        countRunning: () => 0,
      },
      clock,
      server,
      path,
      projectId,
      mirror,
      initialHead: made.value.head,
      refreshedAt,
    });
  } finally {
    await server.stop();
    await rm(home, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
}

async function runGitAt(cwd: string, args: string[]): Promise<string> {
  const result = await runProgram(["git", "-C", cwd, ...args]);
  if (result.kind !== "success") {
    throw new Bug(`git helper failed: ${result.message}`);
  }
  if (result.value.exitCode !== 0) {
    throw new Bug(`git ${args.join(" ")} failed: ${result.value.stderr}`);
  }
  return result.value.stdout;
}

async function commitFile(path: string, name: string, contents: string): Promise<string> {
  await writeFile(join(path, name), contents);
  await runGitAt(path, ["add", "-A"]);
  await runGitAt(path, ["commit", "-m", `Add ${name}`]);
  return (await runGitAt(path, ["rev-parse", "HEAD"])).trim();
}

function countGets(server: GitServer): number {
  return server.requests().filter((request) => request.startsWith("GET ")).length;
}

async function waitFor(predicate: () => boolean, timeoutMs: number, what: string): Promise<number> {
  const started = systemClock.now();
  while (!predicate()) {
    if (systemClock.now() - started >= timeoutMs) {
      throw new Bug(`${what} did not happen in ${timeoutMs} ms`);
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  return systemClock.now() - started;
}

async function changesWithin(predicate: () => boolean, timeoutMs: number): Promise<boolean> {
  const started = systemClock.now();
  while (!predicate()) {
    if (systemClock.now() - started >= timeoutMs) {
      return false;
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  return true;
}

async function waitForHang(server: GitServer): Promise<void> {
  await waitFor(() => server.hanging() === 1, 5000, "the git server hang");
}

function makeRefresher(bench: Bench, countRunning: (projectId: string) => number): Refresher {
  return createRefresher({ ...bench.deps, countRunning });
}

test("GIT-1: a start gets the new commit of the origin", async () => {
  await withBench(async (bench) => {
    const refresher = makeRefresher(bench, () => 0);
    try {
      await runGitAt(bench.path, ["branch", "dev"]);
      const newHead = await commitFile(bench.path, "b.txt", "b\n");
      const started = await refresher.baseForStart(bench.projectId, "main");
      expect(started.kind).toBe("success");
      if (started.kind === "success") {
        expect(started.value.commit).toBe(newHead);
        expect(started.value.stale).toBeUndefined();
      }

      const unchanged = await refresher.baseForStart(bench.projectId, "dev");
      expect(unchanged.kind).toBe("success");
      if (unchanged.kind === "success") {
        expect(unchanged.value.commit).toBe(bench.initialHead);
        expect(unchanged.value.stale).toBeUndefined();
      }
    } finally {
      await refresher.stop();
    }
  });
});

test("GIT-2: a project with a running workspace is refreshed every 2 minutes", async () => {
  await withBench(async (bench) => {
    let running = 1;
    const refresher = makeRefresher(bench, () => running);
    try {
      const before = countGets(bench.server);
      refresher.start();
      bench.clock.advance(120000);
      const elapsed = await waitFor(() => countGets(bench.server) > before, 5000, "a refresh GET");
      expect(elapsed).toBeLessThan(5000);

      running = 0;
      const getsBeforeSecond = countGets(bench.server);
      bench.clock.advance(120000);
      expect(await changesWithin(() => countGets(bench.server) > getsBeforeSecond, 100)).toBe(
        false,
      );
    } finally {
      await refresher.stop();
    }

    running = 1;
    const getsAfterStop = countGets(bench.server);
    bench.clock.advance(240000);
    expect(await changesWithin(() => countGets(bench.server) > getsAfterStop, 100)).toBe(false);
  });
});

test("GIT-2: stop waits for the write of a running refresh", async () => {
  await withBench(async (bench) => {
    let notifyStarted = () => {};
    const updateStarted = new Promise<void>((resolve) => {
      notifyStarted = resolve;
    });
    let releaseUpdate = () => {};
    const updateGate = new Promise<"released">((resolve) => {
      releaseUpdate = () => resolve("released");
    });
    let updateCalls = 0;
    const baseRecords = bench.deps.records;
    const records: RefresherDeps["records"] = {
      list: () => baseRecords.list(),
      get: (id) => baseRecords.get(id),
      add: (id, make) => baseRecords.add(id, make),
      update: async (id, change) => {
        updateCalls += 1;
        notifyStarted();
        await updateGate;
        return baseRecords.update(id, change);
      },
    };
    const refresher = createRefresher({
      clock: bench.clock,
      records,
      directories: bench.deps.directories,
      countRunning: () => 0,
    });
    try {
      const refreshing = refresher.refresh(bench.projectId);
      await updateStarted;
      let stopResolved = false;
      const stopping = refresher.stop().then(() => {
        stopResolved = true;
      });
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(stopResolved).toBe(false);
      releaseUpdate();
      await stopping;
      expect(stopResolved).toBe(true);
      const refreshed = await refreshing;
      expect(refreshed.kind).toBe("success");

      const callsAfterStop = updateCalls;
      const afterStop = await refresher.refresh(bench.projectId);
      expect(afterStop.kind).toBe("unknown");
      if (afterStop.kind === "unknown") {
        expect(afterStop.cause).toBe("interrupted");
      }
      expect(updateCalls).toBe(callsAfterStop);
    } finally {
      releaseUpdate();
      await refresher.stop();
    }
  });
});

test("GIT-3: a start continues with the mirror", async () => {
  await withBench(async (bench) => {
    const refresher = makeRefresher(bench, () => 0);
    try {
      await bench.server.stop();
      const started = await refresher.baseForStart(bench.projectId, "main");
      expect(started.kind).toBe("success");
      if (started.kind === "success") {
        expect(started.value.commit).toBe(bench.initialHead);
        expect(started.value.stale).toBeDefined();
        expect(started.value.stale?.at).toBe(bench.refreshedAt);
      }

      const absent = await refresher.baseForStart(bench.projectId, "nope");
      expect(absent.kind).toBe("failure");
      if (absent.kind === "failure") {
        expect(absent.reason).toBe("no_base_commit");
      }
    } finally {
      await refresher.stop();
    }
  });
});

test("GIT-4: a failed refresh keeps the time of the last good one", async () => {
  await withBench(async (bench) => {
    const refresher = makeRefresher(bench, () => 0);
    try {
      bench.server.setMode("refuse");
      const failed = await refresher.refresh(bench.projectId);
      expect(failed.kind).toBe("failure");
      const afterFailure = bench.deps.records.get(bench.projectId);
      expect(afterFailure.found).toBe(true);
      if (afterFailure.found) {
        expect(afterFailure.item.refreshedAt).toBe(bench.refreshedAt);
        expect(afterFailure.item.refreshFailure).toBe("git refused the command.");
      }

      bench.clock.advance(5000);
      bench.server.setMode("normal");
      const refreshed = await refresher.refresh(bench.projectId);
      expect(refreshed).toEqual({ kind: "success", value: true });
      const afterSuccess = bench.deps.records.get(bench.projectId);
      expect(afterSuccess.found).toBe(true);
      if (afterSuccess.found) {
        expect(afterSuccess.item.refreshFailure).toBeUndefined();
        expect(afterSuccess.item.refreshedAt).toBe(bench.clock.now());
      }
    } finally {
      await refresher.stop();
    }
  });
});

test("GIT-1: a commit that comes during a fetch gets a fetch of its own", async () => {
  await withBench(async (bench) => {
    const refresher = makeRefresher(bench, () => 0);
    try {
      await commitFile(bench.path, "b.txt", "b\n");
      bench.server.setMode("hang");
      const first = refresher.refresh(bench.projectId);
      await waitForHang(bench.server);
      const getsBefore = countGets(bench.server);

      const newHead = await commitFile(bench.path, "c.txt", "c\n");
      bench.server.setMode("normal");
      const second = refresher.refresh(bench.projectId);
      const third = refresher.refresh(bench.projectId);

      bench.clock.advance(180000);
      const [firstResult, secondResult, thirdResult] = await Promise.all([first, second, third]);
      expect(firstResult.kind).toBe("unknown");
      expect(secondResult.kind).toBe("success");
      expect(thirdResult.kind).toBe("success");

      const branches = await listBranches(bench.clock, bench.mirror);
      expect(branches.kind).toBe("success");
      if (branches.kind === "success") {
        const main = branches.value.find((entry) => entry.name === "main");
        expect(main?.commit).toBe(newHead);
      }
      expect(countGets(bench.server)).toBe(getsBefore + 1);
    } finally {
      await refresher.stop();
    }
  });
});
