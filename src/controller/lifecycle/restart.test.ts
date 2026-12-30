import { expect, test } from "bun:test";
import { assertNever } from "../../shared/bug";
import { failure, success, unknown } from "../../shared/outcome";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { workspaceNames } from "../data-model/object-names";
import { type AgentCommands, runAgentStep } from "./agent-start";
import { restartWorkspace } from "./restart";
import type { StartStep } from "./start";

function fieldOf(params: unknown, key: string): unknown {
  if (typeof params !== "object" || params === null || !(key in params)) {
    return undefined;
  }
  return (params as Record<string, unknown>)[key];
}

test("LFC-13: a restart goes from running through creating to running", async () => {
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

    const result = await restartWorkspace(bench.deps, workspaceId);
    expect(result).toEqual(success({ state: "running" }));
    expect(changes).toEqual(["creating", "running"]);
    expect(changes).not.toContain("stopped");

    const calls = bench.engine.calls();
    const stopIndex = calls.findIndex(
      (call) => call[0] === "stop" && call[call.length - 1] === names.main,
    );
    const rmIndex = calls.findIndex(
      (call) => call[0] === "rm" && call[call.length - 1] === names.main,
    );
    expect(stopIndex).toBeGreaterThanOrEqual(0);
    expect(rmIndex).toBeGreaterThanOrEqual(0);
    expect(rmIndex).toBeGreaterThan(stopIndex);
  } finally {
    await bench.stop();
  }
});

test("LFC-16: a restart tells the agent program to continue", async () => {
  const resume = ["/home/agent/agent", "--continue"];
  const commands: AgentCommands = {
    first: (text) => ["/home/agent/agent", text],
    resume: () => resume,
    env: {},
    promptRoute: "argument",
  };
  const steps: StartStep[] = [
    {
      name: "agent",
      run: async (context) => {
        const connected = await context.deps.links.connect(context.workspaceId);
        switch (connected.kind) {
          case "success":
            context.hello = connected.value;
            return await runAgentStep(context, commands);
          case "failure":
            return failure(connected.reason, connected.message, connected.externalText);
          case "unknown":
            return unknown(connected.cause, connected.message, connected.externalText);
          default:
            return assertNever(connected);
        }
      },
    },
  ];
  const instance = "b".repeat(32);
  const bench = await makeLifecycleBench({
    steps,
    supervisor: {
      protocol: 1,
      instance,
      supports: [],
      needs: [],
      answers: {
        hello: [{ ok: { protocol: 1, instance, revision: 0, supports: [], needs: [] } }],
        "term.open": [{ ok: { state: "done", result: true } }],
        "term.state": [{ ok: { state: "ended", exitCode: 0 } }],
      },
    },
  });
  try {
    const workspaceId = await bench.addWorkspace({ state: "running", agentStartMark: "started" });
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

    const result = await restartWorkspace(bench.deps, workspaceId);
    expect(result).toEqual(success({ state: "running" }));
    const received = await bench.received();
    const open = received.find(
      (call) => call.method === "term.open" && fieldOf(call.params, "terminal") === "agent",
    );
    expect(open).toBeDefined();
    if (open !== undefined) {
      expect(fieldOf(open.params, "argv")).toEqual(commands.resume());
    }
  } finally {
    await bench.stop();
  }
});

test("LFC-13: a restart without an answer to the read changes nothing", async () => {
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
    bench.engine.answer(["inspect", "container"], unknown("timeout", "no answer"));

    const result = await restartWorkspace(bench.deps, workspaceId);
    expect(result.kind).toBe("unknown");
    expect(bench.read(workspaceId).state).toBe("running");
    const calls = bench.engine.calls();
    expect(calls.some((call) => call[0] === "stop")).toBe(false);
  } finally {
    await bench.stop();
  }
});
