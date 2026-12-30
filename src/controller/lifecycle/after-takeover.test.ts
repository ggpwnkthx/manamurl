import { expect, test } from "bun:test";
import type { HelloAnswer } from "../../shared/link/schemas";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { LifecycleData } from "../../shared/records/lifecycle-data";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import { defaultScript } from "../../testing/test-supervisor";
import { configLabel, type DiscoveryData } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { adoptWorkspaces } from "./adoption";
import { firstContact } from "./after-takeover";
import { type AgentCommands, runAgentStep } from "./agent-start";
import { archiveWorkspace } from "./marks";
import { reconcileHost } from "./reconcile";
import { restartWorkspace } from "./restart";
import { type StartStep, startWorkspace } from "./start";
import { stopWorkspace } from "./stop";

const READ_COMMANDS: ReadonlySet<string> = new Set(["ps", "inspect", "version"]);
const BASE_COMMIT = "a".repeat(40);

const noRemoval = async (): Promise<Outcome<true, string>> =>
  failure("not_available", "The removal comes in a later version.");

function adoptedLifecycle(): LifecycleData {
  return {
    taskPrompt: "Test task",
    attempt: 1,
    adopted: true,
    promptTyped: false,
  };
}

function discovery(change: Partial<DiscoveryData> = {}): DiscoveryData {
  return {
    workspaceId: "wsold001",
    workspaceName: "adopted-one",
    branch: "main",
    baseCommit: BASE_COMMIT,
    harness: "claude",
    projectId: "project1",
    projectName: "project",
    source: "/srv/repo",
    values: {
      mainBranch: "main",
      publication: "ask",
      networkMode: "public",
      allow: [],
      ports: [],
      pids: 4096,
      nested: false,
    },
    ...change,
  };
}

function containerOf(
  data: DiscoveryData,
  options: { running?: boolean; image?: string } = {},
): ContainerData {
  const running = options.running ?? true;
  const image = options.image ?? "workspace-image:1";
  const config = configLabel(data);
  if (config.kind !== "success") {
    throw new Error(`configLabel failed: ${config.message}`);
  }
  const labels = {
    ...config.value,
    "manamurl.managed": "1",
    "manamurl.workspace": data.workspaceId,
    "manamurl.role": "workspace",
  };
  return {
    id: "1".repeat(64),
    name: workspaceNames(data.workspaceId).main,
    labels,
    running,
    image,
    state: running ? "running" : "exited",
    mounts: [],
    addresses: [],
    raw: {
      Config: { Image: image, Labels: labels },
      State: { Running: running, OOMKilled: false },
    },
  };
}

function mainContainer(
  workspaceId: string,
  main: { running: boolean; exitCode?: number },
): ContainerData {
  const names = workspaceNames(workspaceId);
  return {
    id: "2".repeat(64),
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
        OOMKilled: false,
      },
    },
  };
}

function useCommands(bench: LifecycleBench, commands: AgentCommands): void {
  const steps: StartStep[] = bench.deps.steps.map((step) =>
    step.name === "agent"
      ? { name: "agent", run: async (context) => await runAgentStep(context, commands) }
      : step,
  );
  bench.deps.steps.splice(0, bench.deps.steps.length, ...steps);
}

function openedAgentCalls(calls: { method: string; params: unknown }[]): { argv?: unknown }[] {
  const opened: { argv?: unknown }[] = [];
  for (const call of calls) {
    if (
      call.method !== "term.open" ||
      call.params === null ||
      typeof call.params !== "object" ||
      !("terminal" in call.params) ||
      call.params.terminal !== "agent"
    ) {
      continue;
    }
    opened.push(call.params as { argv?: unknown });
  }
  return opened;
}

test("LFC-53: the four commands refuse an adopted workspace", async () => {
  const bench = await makeLifecycleBench();
  try {
    const commands: readonly {
      run: (workspaceId: string) => Promise<Outcome<unknown, string>>;
    }[] = [
      { run: async (workspaceId) => await startWorkspace(bench.deps, workspaceId, "first_start") },
      { run: async (workspaceId) => await stopWorkspace(bench.deps, workspaceId) },
      { run: async (workspaceId) => await restartWorkspace(bench.deps, workspaceId) },
      { run: async (workspaceId) => await archiveWorkspace(bench.deps, workspaceId) },
    ];
    for (const state of ["running", "stopped"] as const) {
      for (const command of commands) {
        const workspaceId = await bench.addWorkspace({
          state,
          lifecycle: adoptedLifecycle(),
        });
        if (state === "running") {
          bench.engine.setContainer(workspaceNames(workspaceId).main, { running: true });
        }
        const before = bench.engine.calls().length;
        const result = await command.run(workspaceId);
        expect(result.kind).toBe("failure");
        if (result.kind === "failure") {
          expect(result.reason).toBe("adopted");
        }
        const calls = bench.engine.calls().slice(before);
        expect(calls.every((call) => READ_COMMANDS.has(call[0] ?? ""))).toBe(true);
        const record = bench.read(workspaceId);
        expect(record.state).toBe(state);
        expect(record.archived).toBe(false);
        expect(record.lifecycle?.adopted).toBe(true);
      }
    }
  } finally {
    await bench.stop();
  }
});

test("LFC-53: a host check of an adopted workspace sends only reads", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({
      state: "running",
      lifecycle: adoptedLifecycle(),
    });
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: true });
    await reconcileHost(
      bench.deps,
      bench.hostId,
      [mainContainer(workspaceId, { running: true })],
      noRemoval,
    );
    expect(bench.read(workspaceId).state).toBe("running");

    bench.engine.setContainer(names.main, { running: false, exitCode: 0 });
    await reconcileHost(
      bench.deps,
      bench.hostId,
      [mainContainer(workspaceId, { running: false, exitCode: 0 })],
      noRemoval,
    );
    expect(bench.read(workspaceId).state).toBe("stopped");

    bench.engine.setContainer(names.main, { running: true });
    await reconcileHost(
      bench.deps,
      bench.hostId,
      [mainContainer(workspaceId, { running: true })],
      noRemoval,
    );
    expect(bench.read(workspaceId).state).toBe("running");

    const calls = bench.engine.calls();
    expect(calls.every((call) => READ_COMMANDS.has(call[0] ?? ""))).toBe(true);
    expect(await bench.received()).toEqual([]);
  } finally {
    await bench.stop();
  }
});

test("LFC-41: the supervisor instance of the label is not used", async () => {
  const oldInstance = "old";
  const newInstance = "b".repeat(32);
  const runningTerminal = {
    terminal: "agent",
    generation: 1,
    cols: 80,
    rows: 24,
    state: "running",
    exitCode: null,
  };
  const hello: HelloAnswer = {
    protocol: 1,
    instance: newInstance,
    revision: 0,
    supports: [],
    needs: [],
    terminals: [runningTerminal],
  };
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({
      instance: newInstance,
      answers: {
        hello: [{ ok: hello }],
      },
    }),
  });
  try {
    const data = discovery({ supervisorInstance: oldInstance });
    const main = containerOf(data, { running: true });
    await adoptWorkspaces(bench.deps, bench.hostId, [main]);
    const workspaceId = data.workspaceId;
    expect(bench.read(workspaceId).lifecycle?.adopted).toBe(true);
    expect(bench.read(workspaceId)).not.toHaveProperty("supervisorInstance");

    const contacted = await firstContact(bench.deps, workspaceId, hello);
    expect(contacted).toEqual(success({ agent: "running" }));
    expect(bench.read(workspaceId).supervisorInstance).toBe(newInstance);

    bench.engine.setContainer(workspaceNames(workspaceId).main, { running: true });
    await reconcileHost(bench.deps, bench.hostId, [main], noRemoval);
    expect(bench.read(workspaceId).supervisorInstance).toBe(newInstance);
    expect(openedAgentCalls(await bench.received())).toHaveLength(0);
  } finally {
    await bench.stop();
  }
});

test("LFC-50: no agent starts before a command", async () => {
  const instance = "c".repeat(32);
  const commands: AgentCommands = {
    first: (text) => ["/home/agent/test-agent.sh", text],
    resume: () => ["/home/agent/test-agent.sh", "--continue"],
    env: {},
    promptRoute: "argument",
  };
  const hello: HelloAnswer = {
    protocol: 1,
    instance,
    revision: 0,
    supports: [],
    needs: [],
    terminals: [],
  };
  const bench = await makeLifecycleBench({
    supervisor: defaultScript({
      instance,
      answers: {
        hello: [{ ok: hello }],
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
    useCommands(bench, commands);
    const workspaceId = await bench.addWorkspace({
      state: "running",
      agentStartMark: "asked",
      lifecycle: adoptedLifecycle(),
    });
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

    const contacted = await firstContact(bench.deps, workspaceId, hello);
    expect(contacted).toEqual(success({ agent: "none" }));
    expect(bench.read(workspaceId)).not.toHaveProperty("supervisorInstance");
    expect(bench.read(workspaceId).agentStartMark).toBe("asked");

    const containers = [mainContainer(workspaceId, { running: true })];
    await reconcileHost(bench.deps, bench.hostId, containers, noRemoval);
    await reconcileHost(bench.deps, bench.hostId, containers, noRemoval);
    expect(openedAgentCalls(await bench.received())).toHaveLength(0);

    const started = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(started).toEqual(success({ state: "running" }));
    const opened = openedAgentCalls(await bench.received());
    expect(opened).toHaveLength(1);
    expect(opened[0]?.argv).toEqual(commands.resume());
  } finally {
    await bench.stop();
  }
});

test("CMP-35: the first hello gives the name", async () => {
  const instance = "d".repeat(32);
  const hello: HelloAnswer = {
    protocol: 1,
    instance,
    revision: 0,
    supports: [],
    needs: [],
    terminals: [],
  };
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({
      state: "stopped",
      lifecycle: adoptedLifecycle(),
    });
    const named = await firstContact(bench.deps, workspaceId, hello, "shop-fix");
    expect(named.kind).toBe("success");
    expect(bench.read(workspaceId).name).toBe("shop-fix");

    const invalid = await firstContact(bench.deps, workspaceId, hello, "a--b");
    expect(invalid.kind).toBe("success");
    expect(bench.read(workspaceId).name).toBe("shop-fix");

    await bench.addWorkspace({ name: "other-name" });
    const taken = await firstContact(bench.deps, workspaceId, hello, "other-name");
    expect(taken.kind).toBe("success");
    expect(bench.read(workspaceId).name).toBe("shop-fix");
  } finally {
    await bench.stop();
  }
});
