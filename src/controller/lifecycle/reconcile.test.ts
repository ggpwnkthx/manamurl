import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failure, type Outcome, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { makeLifecycleBench, runControllerChild } from "../../testing/lifecycle-bench";
import { defaultScript } from "../../testing/test-supervisor";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { type AgentCommands, runAgentStep } from "./agent-start";
import { connectLifecycle } from "./host-events";
import { archiveWorkspace } from "./marks";
import { reconcileHost } from "./reconcile";
import { stopWorkspace } from "./stop";
import { changeState } from "./transitions";

const noRemoval = async (): Promise<Outcome<true, string>> =>
  failure("not_available", "The removal comes in a later version.");

function mainContainer(
  workspaceId: string,
  main: { running: boolean; exitCode?: number; outOfMemory?: boolean },
): ContainerData {
  const names = workspaceNames(workspaceId);
  return {
    id: "1".repeat(64),
    name: names.main,
    labels: { "manamurl.workspace": workspaceId },
    running: main.running,
    image: "w1",
    state: main.running ? "running" : "exited",
    mounts: [],
    addresses: [],
    raw: {
      State: {
        Running: main.running,
        ...(main.exitCode === undefined ? {} : { ExitCode: main.exitCode }),
        OOMKilled: main.outOfMemory ?? false,
      },
    },
  };
}

async function waitFor(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    if (condition()) {
      return;
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  throw new Error("the condition did not become true");
}

test("LFC-29: the end of a link leads to a read of the main container", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: true });
    const connected = await bench.deps.links.connect(workspaceId);
    expect(connected.kind).toBe("success");
    const before = bench.engine.calls().length;
    await bench.supervisor(workspaceId).stop();
    await waitFor(() => bench.engine.calls().length > before);
    expect(bench.engine.calls()[before]).toEqual(["inspect", "container", names.main]);
    await lifecycle.settled();
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("LFC-13 LFC-30: a workspace that works gets only reads", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: true });
    const connected = await bench.deps.links.connect(workspaceId);
    expect(connected.kind).toBe("success");
    const containers = [mainContainer(workspaceId, { running: true })];
    await lifecycle.reconcile(bench.hostId, containers);
    await lifecycle.reconcile(bench.hostId, containers);
    await lifecycle.settled();
    const calls = bench.engine.calls();
    expect(calls.every((call) => ["ps", "inspect", "version"].includes(call[0] ?? ""))).toBe(true);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("LFC-31: a main container that ended gives stopped with its exit code", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: false, exitCode: 137, outOfMemory: true });
    await reconcileHost(
      bench.deps,
      bench.hostId,
      [mainContainer(workspaceId, { running: false, exitCode: 137, outOfMemory: true })],
      noRemoval,
    );
    const record = bench.read(workspaceId);
    expect(record.state).toBe("stopped");
    expect(record.lifecycle?.mainEnd?.exitCode).toBe(137);
    expect(record.lifecycle?.mainEnd?.outOfMemory).toBe(true);
  } finally {
    await bench.stop();
  }
});

test("LFC-31: a read that is not known changes nothing", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    bench.engine.answer(["inspect", "container", names.main], unknown("timeout", "x"));
    const before = bench.deps.store.list(workspaceKind);
    await lifecycle.reconcile(bench.hostId, []);
    await lifecycle.settled();
    expect(bench.deps.store.list(workspaceKind)).toEqual(before);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("LFC-31: T4 and T9 remove the stored end of the main container", async () => {
  const bench = await makeLifecycleBench();
  try {
    const lifecycle = {
      taskPrompt: "Test task",
      attempt: 1,
      adopted: false,
      promptTyped: false,
      mainEnd: { exitCode: 137, outOfMemory: true, endedAt: 123 },
    };
    const t4 = await bench.addWorkspace({ state: "creating", lifecycle });
    const t9 = await bench.addWorkspace({ state: "stopping", lifecycle });
    expect(await changeState(bench.deps, t4, "T4")).toEqual({ kind: "success", value: true });
    expect(await changeState(bench.deps, t9, "T9")).toEqual({ kind: "success", value: true });
    const afterT4 = bench.read(t4);
    const afterT9 = bench.read(t9);
    expect(afterT4.lifecycle).not.toHaveProperty("mainEnd");
    expect(afterT9.lifecycle).not.toHaveProperty("mainEnd");
  } finally {
    await bench.stop();
  }
});

test("LFC-27: a stop continues when the engine accepts it", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    await bench.engine.change([
      "create",
      "--name",
      names.main,
      "--label",
      `manamurl.workspace=${workspaceId}`,
      "w1",
    ]);
    await bench.engine.change(["start", names.main]);
    bench.engine.answer(["stop"], failure("refused", "cannot stop"), 1);
    const first = await stopWorkspace(bench.deps, workspaceId);
    expect(first.kind).toBe("failure");
    expect(bench.read(workspaceId).state).toBe("stopping");

    await lifecycle.reconcile(bench.hostId, [mainContainer(workspaceId, { running: true })]);
    await lifecycle.settled();
    expect(bench.read(workspaceId).state).toBe("stopped");
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("LFC-27: a new controller continues a stop", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-reconcile-"));
  try {
    const setup = await makeLifecycleBench({ directory });
    let workspaceId: string;
    try {
      workspaceId = await setup.addWorkspace({ state: "running" });
      const names = workspaceNames(workspaceId);
      await setup.engine.change([
        "create",
        "--name",
        names.main,
        "--label",
        `manamurl.workspace=${workspaceId}`,
        "w1",
      ]);
      await setup.engine.change(["start", names.main]);
    } finally {
      await setup.stop();
    }
    const child = runControllerChild(directory, ["--hold", "stop", "stop", workspaceId]);
    try {
      await child.waitFor("held");
      await child.kill();
    } finally {
      await child.kill();
    }
    const verify = await makeLifecycleBench({ directory });
    const lifecycle = connectLifecycle(verify.deps);
    try {
      await lifecycle.reconcile(verify.hostId, [mainContainer(workspaceId, { running: true })]);
      await lifecycle.settled();
      expect(verify.read(workspaceId).state).toBe("stopped");
    } finally {
      lifecycle.stop();
      await verify.stop();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("LFC-32: a container of a workspace in error is stopped", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ state: "error", explanation: "x" });
    const names = workspaceNames(workspaceId);
    await bench.engine.change([
      "create",
      "--name",
      names.main,
      "--label",
      `manamurl.workspace=${workspaceId}`,
      "w1",
    ]);
    await bench.engine.change(["start", names.main]);
    const changes: string[] = [];
    const originalLog = bench.deps.logger.log.bind(bench.deps.logger);
    bench.deps.logger.log = (input) => {
      const match = /changed from \S+ to (\S+)\./.exec(input.message);
      if (input.event === "workspace.state" && match !== null) {
        const to = match[1];
        if (to !== undefined) {
          changes.push(to);
        }
      }
      originalLog(input);
    };

    await reconcileHost(
      bench.deps,
      bench.hostId,
      [mainContainer(workspaceId, { running: true })],
      noRemoval,
    );
    const record = bench.read(workspaceId);
    expect(changes).toEqual(["stopping", "error"]);
    const inspected = await bench.engine.inspect("container", names.main);
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success" && inspected.value.found) {
      const item = inspected.value.item as { State?: { Running?: boolean } };
      expect(item.State?.Running).toBe(false);
    }
    expect(record.explanation).toBe("x");
  } finally {
    await bench.stop();
  }
});

test("LFC-33: an archived workspace is stopped when its host answers", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    await bench.engine.change([
      "create",
      "--name",
      names.main,
      "--label",
      `manamurl.workspace=${workspaceId}`,
      "w1",
    ]);
    await bench.engine.change(["start", names.main]);
    const online = bench.deps.hostOf;
    bench.deps.hostOf = () => failure("host_not_online", "The host is not online.");
    const archived = await archiveWorkspace(bench.deps, workspaceId);
    expect(archived.kind).toBe("success");
    expect(bench.read(workspaceId).archived).toBe(true);
    bench.deps.hostOf = online;

    await lifecycle.reconcile(bench.hostId, [mainContainer(workspaceId, { running: true })]);
    await lifecycle.settled();
    const inspected = await bench.engine.inspect("container", names.main);
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success" && inspected.value.found) {
      const item = inspected.value.item as { State?: { Running?: boolean } };
      expect(item.State?.Running).toBe(false);
    }
    expect(bench.read(workspaceId).state).toBe("stopped");
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("LFC-47: a stopped workspace with an agent terminal becomes running", async () => {
  const instance = "c".repeat(32);
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({
      instance,
      answers: {
        hello: [
          {
            ok: {
              protocol: 1,
              instance,
              revision: 0,
              supports: [],
              needs: [],
              terminals: [
                {
                  terminal: "agent",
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
      },
    }),
  });
  try {
    const workspaceId = await bench.addWorkspace({ state: "stopped" });
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: true });
    expect(bench.read(workspaceId).state).toBe("stopped");

    await reconcileHost(
      bench.deps,
      bench.hostId,
      [mainContainer(workspaceId, { running: true })],
      noRemoval,
    );

    expect(bench.read(workspaceId).state).toBe("running");
    expect(bench.read(workspaceId).supervisorInstance).toBe(instance);
    expect(bench.read(workspaceId).agentStartMark).toBe("started");
    const inspected = await bench.engine.inspect("container", names.main);
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success" && inspected.value.found) {
      const item = inspected.value.item as { State?: { Running?: boolean } };
      expect(item.State?.Running).toBe(true);
    }
    expect(bench.engine.calls().some((call) => call[0] === "stop")).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("LFC-48: a container that the engine started again continues its agent", async () => {
  const oldInstance = "b".repeat(32);
  const newInstance = "c".repeat(32);
  const commands: AgentCommands = {
    first: (text) => ["test-agent.sh", text],
    resume: () => ["test-agent.sh", "--continue"],
    env: {},
    promptRoute: "argument",
  };
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({
      instance: newInstance,
      answers: {
        hello: [
          {
            ok: {
              protocol: 1,
              instance: newInstance,
              revision: 0,
              supports: [],
              needs: [],
              terminals: [],
            },
          },
        ],
        "repo.init": [
          {
            ok: {
              state: "done",
              result: { head: "0".repeat(40), made: true },
            },
          },
        ],
        "term.open": [{ ok: { state: "done", result: true } }],
        "term.state": [{ ok: { state: "ended", exitCode: 0 } }],
      },
    }),
  });
  try {
    const workspaceId = await bench.addWorkspace({
      state: "running",
      agentStartMark: "started",
      supervisorInstance: oldInstance,
      lifecycle: {
        taskPrompt: "Test task",
        attempt: 1,
        adopted: false,
        promptTyped: false,
      },
    });
    const agentIndex = bench.deps.steps.findIndex((step) => step.name === "agent");
    expect(agentIndex).toBeGreaterThanOrEqual(0);
    if (agentIndex >= 0) {
      bench.deps.steps.splice(agentIndex, 1, {
        name: "agent",
        run: async (context) => await runAgentStep(context, commands),
      });
    }
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: false, exitCode: 0 });
    const changes: string[] = [];
    const originalLog = bench.deps.logger.log.bind(bench.deps.logger);
    bench.deps.logger.log = (input) => {
      const match = /changed from \S+ to (\S+)\./.exec(input.message);
      if (input.event === "workspace.state" && match !== null) {
        const to = match[1];
        if (to !== undefined) {
          changes.push(to);
        }
      }
      originalLog(input);
    };

    const firstList = [mainContainer(workspaceId, { running: false, exitCode: 0 })];
    expect(firstList[0]?.running).toBe(false);
    await reconcileHost(bench.deps, bench.hostId, firstList, noRemoval);
    expect(bench.read(workspaceId).state).toBe("stopped");
    expect(bench.read(workspaceId).lifecycle?.mainEnd?.exitCode).toBe(0);

    bench.engine.setContainer(names.main, { running: true });
    const secondList = [mainContainer(workspaceId, { running: true })];
    expect(secondList[0]?.running).toBe(true);
    await reconcileHost(bench.deps, bench.hostId, secondList, noRemoval);

    expect(bench.read(workspaceId).state).toBe("running");
    expect(bench.read(workspaceId).supervisorInstance).toBe(newInstance);
    expect(changes).toEqual(["stopped", "running", "creating", "running"]);
    const opened = (await bench.received()).filter((call) => {
      if (call.method !== "term.open" || call.params === null || typeof call.params !== "object") {
        return false;
      }
      return "terminal" in call.params && call.params.terminal === "agent";
    });
    expect(opened).toHaveLength(1);
    const params = opened[0]?.params as { argv: string[] };
    expect(params.argv).toEqual(commands.resume());
  } finally {
    await bench.stop();
  }
});

test("LFC-49: a container that runs after a stop command is stopped", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    await bench.engine.change([
      "create",
      "--name",
      names.main,
      "--label",
      `manamurl.workspace=${workspaceId}`,
      "w1",
    ]);
    await bench.engine.change(["start", names.main]);
    const stopped = await stopWorkspace(bench.deps, workspaceId);
    expect(stopped.kind).toBe("success");
    expect(bench.read(workspaceId).state).toBe("stopped");

    bench.engine.setContainer(names.main, { running: true });
    const lifecycle = connectLifecycle(bench.deps);
    try {
      await lifecycle.reconcile(bench.hostId, [mainContainer(workspaceId, { running: true })]);
      await lifecycle.settled();
    } finally {
      lifecycle.stop();
    }

    const inspected = await bench.engine.inspect("container", names.main);
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success" && inspected.value.found) {
      const item = inspected.value.item as { State?: { Running?: boolean } };
      expect(item.State?.Running).toBe(false);
    }
    expect(bench.read(workspaceId).state).toBe("stopped");
    expect((await bench.received()).some((call) => call.method === "term.open")).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("LFC-47: no answer to hello decides nothing", async () => {
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({ answers: { hello: [{ silent: true }] } }),
  });
  try {
    const workspaceId = await bench.addWorkspace({ state: "stopped" });
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: true });
    const reconciling = reconcileHost(
      bench.deps,
      bench.hostId,
      [mainContainer(workspaceId, { running: true })],
      noRemoval,
    );
    bench.clock.advance(60000);
    await reconciling;
    expect(bench.read(workspaceId).state).toBe("stopped");
    expect(bench.engine.calls().some((call) => call[0] === "stop")).toBe(false);
  } finally {
    await bench.stop();
  }
});
