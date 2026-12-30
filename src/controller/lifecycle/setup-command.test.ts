import { expect, test } from "bun:test";
import { success } from "../../shared/outcome";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import { TestClock } from "../../testing/test-clock";
import {
  defaultScript,
  type ScriptedAnswer,
  type SupervisorScript,
} from "../../testing/test-supervisor";
import { runSetupCommand } from "./setup-command";
import { type StartContext, startWorkspace } from "./start";

function withRepoInit(answers: Record<string, ScriptedAnswer[]>): SupervisorScript {
  return defaultScript({
    answers: {
      "repo.init": [
        {
          ok: {
            state: "done",
            result: { head: "0".repeat(40), made: true },
          },
        },
      ],
      ...answers,
    },
  });
}

async function setSetup(bench: LifecycleBench, command: string): Promise<void> {
  const changed = await bench.deps.projects.update(bench.projectId, (old) =>
    success({ ...old, settings: { ...old.settings, setup: command } }),
  );
  expect(changed.kind).toBe("success");
}

function setupOpens(calls: Awaited<ReturnType<LifecycleBench["received"]>>) {
  return calls.filter((call) => {
    if (call.method !== "term.open" || call.params === null || typeof call.params !== "object") {
      return false;
    }
    return "terminal" in call.params && call.params.terminal === "setup";
  });
}

test("PRJ-20: the setup command runs with bash in the workspace directory", async () => {
  const bench = await makeLifecycleBench({
    supervisor: withRepoInit({
      "term.open": [{ ok: { state: "done", result: true } }],
      "term.state": [{ ok: { state: "ended", exitCode: 0 } }],
    }),
  });
  try {
    await setSetup(bench, "pwd; echo $BASH_VERSION");
    const workspaceId = await bench.addWorkspace();
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result).toEqual(success({ state: "running" }));
    const opened = setupOpens(await bench.received());
    expect(opened).toHaveLength(1);
    expect(opened[0]?.params).toMatchObject({
      terminal: "setup",
      argv: ["bash", "-c", "pwd; echo $BASH_VERSION"],
      cwd: "/workspace",
    });
  } finally {
    await bench.stop();
  }
});

test("PRJ-21: the exit code reaches the person and the agent", async () => {
  const bench = await makeLifecycleBench({
    supervisor: withRepoInit({
      "term.open": [{ ok: { state: "done", result: true } }],
      "term.state": [{ ok: { state: "ended", exitCode: 3 } }],
    }),
  });
  try {
    await setSetup(bench, "exit 3");
    const workspaceId = await bench.addWorkspace();
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result).toEqual(success({ state: "running" }));
    const problem = bench.deps.problems
      .present()
      .find((entry) => entry.key === `setup:${workspaceId}`);
    expect(problem).toBeDefined();
    expect(problem?.error.cause).toContain("3");
    expect(bench.read(workspaceId).lifecycle?.setupNotice).toContain("3");
  } finally {
    await bench.stop();
  }
});

test("LFC-24: the setup command runs only at the first start", async () => {
  const bench = await makeLifecycleBench({
    supervisor: withRepoInit({
      hello: [
        {
          ok: {
            protocol: 1,
            instance: "a".repeat(32),
            revision: 0,
            supports: [],
            needs: [],
            terminals: [],
          },
        },
      ],
      "term.open": [{ ok: { state: "done", result: true } }],
      "term.state": [{ ok: { state: "ended", exitCode: 0 } }],
    }),
  });
  try {
    await setSetup(bench, "true");
    const workspaceId = await bench.addWorkspace();
    const first = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(first).toEqual(success({ state: "running" }));
    const second = await startWorkspace(bench.deps, workspaceId, "other_start");
    expect(second).toEqual(success({ state: "running" }));
    expect(setupOpens(await bench.received())).toHaveLength(1);
  } finally {
    await bench.stop();
  }

  const resumed = await makeLifecycleBench({
    supervisor: withRepoInit({
      hello: [
        {
          ok: {
            protocol: 1,
            instance: "a".repeat(32),
            revision: 0,
            supports: [],
            needs: [],
            terminals: [
              {
                terminal: "setup",
                generation: 1,
                cols: 80,
                rows: 24,
                state: "running",
                exitCode: null,
              },
            ],
          },
        },
      ],
      "term.open": [{ ok: { state: "done", result: true } }],
      "term.state": [{ ok: { state: "ended", exitCode: 0 } }],
    }),
  });
  try {
    await setSetup(resumed, "true");
    const workspaceId = await resumed.addWorkspace({
      lifecycle: {
        taskPrompt: "Test task",
        attempt: 1,
        adopted: false,
        promptTyped: false,
        setup: { state: "started" },
      },
    });
    const result = await startWorkspace(resumed.deps, workspaceId, "first_start");
    expect(result).toEqual(success({ state: "running" }));
    expect(setupOpens(await resumed.received())).toHaveLength(0);
  } finally {
    await resumed.stop();
  }
});

test("PRJ-20: the start continues after 15 minutes", async () => {
  const bench = await makeLifecycleBench({
    supervisor: withRepoInit({
      "term.open": [{ ok: { state: "done", result: true } }],
      "term.state": [{ ok: { state: "running", exitCode: null } }],
    }),
  });
  try {
    await setSetup(bench, "sleep 1000");
    const workspaceId = await bench.addWorkspace();
    const linked = await bench.deps.links.connect(workspaceId);
    if (linked.kind !== "success") {
      throw new Error(linked.message);
    }
    const host = bench.deps.hostOf(bench.hostId);
    if (host.kind !== "success") {
      throw new Error(host.message);
    }
    let markScheduled: () => void = () => {};
    const scheduled = new Promise<void>((resolve) => {
      markScheduled = resolve;
    });
    const setupClock = new TestClock(bench.clock.now());
    let signaled = false;
    const context: StartContext = {
      workspaceId,
      kind: "first_start",
      signal: new AbortController().signal,
      deps: {
        ...bench.deps,
        clock: {
          now: () => setupClock.now(),
          after: (ms, run) => {
            const cancel = setupClock.after(ms, run);
            if (!signaled) {
              signaled = true;
              markScheduled();
            }
            return cancel;
          },
        },
      },
      host: host.value,
      before: { main: "absent" },
      keep: false,
      hello: linked.value,
      targets: [],
    };
    const starting = runSetupCommand(context);
    await scheduled;
    setupClock.advance(900000);
    const result = await starting;
    expect(result).toEqual(success(true));
    expect(bench.read(workspaceId).lifecycle?.setup).toEqual({ state: "still_running" });
  } finally {
    await bench.stop();
  }
});
