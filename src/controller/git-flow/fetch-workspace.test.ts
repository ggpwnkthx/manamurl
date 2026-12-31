import { expect, test } from "bun:test";
import { startGitFlowBench } from "../../testing/git-flow-bench";
import { realEnvironment } from "../../testing/isolation";
import { TestClock } from "../../testing/test-clock";
import { startTestSupervisor } from "../../testing/test-supervisor";
import type { EngineAccess } from "../engine-results/engine";
import { engineAddress } from "./engine-address";
import { fetchWorkspaceHead } from "./fetch-workspace";

async function runProgram(
  argv: readonly string[],
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const child = Bun.spawn({
    cmd: [...argv],
    env: { ...process.env, ...realEnvironment },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { exitCode, stdout, stderr };
}

test("GIT-25: a false report of the supervisor has no effect", async () => {
  const bench = await startGitFlowBench();
  const supervisor = await startTestSupervisor({
    protocol: 1,
    instance: "a".repeat(32),
    supports: [],
    needs: [],
    answers: {
      "repo.status": [{ ok: { head: "0".repeat(40) } }],
    },
  });
  try {
    const workspace = bench.workspaces[0];
    if (workspace === undefined) {
      throw new Error("the bench has no workspace");
    }
    const connected = await bench.test.connect(workspace.id, supervisor);
    expect(connected.kind).toBe("success");

    const commit = await bench.commit({ "hello.txt": "hello\n" });
    const fetched = await fetchWorkspaceHead(bench.test.controller, workspace.id);
    expect(fetched.kind).toBe("success");
    if (fetched.kind === "success") {
      expect(fetched.value.commit).toBe(commit);
    }

    const printed = await runProgram([
      "git",
      "-C",
      bench.mirror,
      "rev-parse",
      `refs/manamurl/${workspace.id}/head`,
    ]);
    expect(printed.exitCode).toBe(0);
    expect(printed.stdout.trim()).toBe(commit);

    // A sequence of the lifecycle, for example a stop, and a fetch do not wait for each other.
    const second = await bench.commit({ "hello.txt": "again\n" });
    const inLock = await bench.test.controller.lifecycle.locks.run(workspace.id, "stop", () =>
      Promise.all([
        fetchWorkspaceHead(bench.test.controller, workspace.id),
        fetchWorkspaceHead(bench.test.controller, workspace.id),
      ]),
    );
    for (const outcome of inLock) {
      expect(outcome.kind === "success" && outcome.value.commit).toBe(second);
    }

    const received = await supervisor.received();
    expect(received.some((message) => message.method === "repo.status")).toBe(false);
  } finally {
    await supervisor.stop();
    await bench.stop();
  }
});

test("GIT-25: the words of an address stay whole", () => {
  const engine: EngineAccess = {
    kind: "podman",
    program: "/a b/podman",
    route: { kind: "local" },
    clock: new TestClock(1700000000000),
  };
  const result = engineAddress(engine, ["50%"]);
  expect(result.address).toBe("ext::/a% b/podman 50%%");
});

test("GIT-25: a branch that is absent has its own reason", async () => {
  const bench = await startGitFlowBench();
  try {
    const workspace = bench.workspaces[0];
    if (workspace === undefined) {
      throw new Error("the bench has no workspace");
    }
    const renamed = await runProgram(["git", "-C", workspace.directory, "branch", "-m", "other"]);
    expect(renamed.exitCode).toBe(0);

    const fetched = await fetchWorkspaceHead(bench.test.controller, workspace.id);
    expect(fetched.kind).toBe("failure");
    if (fetched.kind === "failure") {
      expect(fetched.reason).toBe("no_branch");
    }

    const head = await runProgram([
      "git",
      "-C",
      bench.mirror,
      "for-each-ref",
      "--format=%(objectname)",
      `refs/manamurl/${workspace.id}/head`,
    ]);
    expect(head.exitCode).toBe(0);
    expect(head.stdout.trim()).toBe("");
  } finally {
    await bench.stop();
  }
});
