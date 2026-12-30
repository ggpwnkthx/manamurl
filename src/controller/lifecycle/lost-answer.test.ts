import { expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import { success } from "../../shared/outcome";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import {
  defaultScript,
  type ScriptedAnswer,
  type SupervisorScript,
} from "../../testing/test-supervisor";
import type { AgentCommands } from "./agent-start";
import { runAgentStep } from "./agent-start";
import { type AgentStartDecision, decideAgentStart, LOST_CONVERSATION_TEXT } from "./lost-answer";
import { type StartStep, startWorkspace } from "./start";

const INSTANCE = "a".repeat(32);
const OTHER_INSTANCE = "b".repeat(32);
const COMMANDS: AgentCommands = {
  first: (text) => ["/home/agent/test-agent.sh", text],
  resume: () => ["/home/agent/test-agent.sh", "--continue"],
  env: {},
  promptRoute: "argument",
};

function helloAnswer(instance: string, terminals: unknown[]) {
  return {
    ok: {
      protocol: 1,
      instance,
      revision: 0,
      supports: [],
      needs: [],
      terminals,
    },
  };
}

function scriptWith(
  instance: string,
  terminals: unknown[],
  answers: Record<string, ScriptedAnswer[]>,
): SupervisorScript {
  return defaultScript({
    instance,
    answers: {
      hello: [helloAnswer(instance, terminals)],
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

function useCommands(bench: LifecycleBench): void {
  const steps: StartStep[] = bench.deps.steps.map((step) =>
    step.name === "agent"
      ? { name: "agent", run: async (context) => await runAgentStep(context, COMMANDS) }
      : step,
  );
  bench.deps.steps.splice(0, bench.deps.steps.length, ...steps);
}

function openedCalls(calls: { method: string; params: unknown }[]): { argv: string[] }[] {
  const opened: { argv: string[] }[] = [];
  for (const call of calls) {
    if (
      call.method === "term.open" &&
      call.params !== null &&
      typeof call.params === "object" &&
      "terminal" in call.params &&
      call.params.terminal === "agent" &&
      "argv" in call.params &&
      Array.isArray(call.params.argv)
    ) {
      opened.push({ argv: call.params.argv.map((entry) => String(entry)) });
    }
  }
  return opened;
}

async function stateCallCount(bench: LifecycleBench): Promise<number> {
  return (await bench.received()).filter((call) => call.method === "term.state").length;
}

async function advanceAfterFirstState<T>(bench: LifecycleBench, promise: Promise<T>): Promise<T> {
  let settled = false;
  let result: T | undefined;
  void promise.then((value) => {
    result = value;
    settled = true;
  });
  const deadline = systemClock.now() + 5000;
  while (!settled && (await stateCallCount(bench)) === 0 && systemClock.now() < deadline) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  if (settled) {
    return result as T;
  }
  let seen = await stateCallCount(bench);
  for (let step = 0; step < 100 && !settled; step += 1) {
    bench.clock.advance(500);
    for (let wait = 0; wait < 50 && !settled; wait += 1) {
      await new Promise<void>((resolve) => setImmediate(resolve));
      const count = await stateCallCount(bench);
      if (count > seen) {
        seen = count;
        break;
      }
    }
  }
  if (!settled) {
    throw new Error("the start did not end after the clock advanced");
  }
  return result as T;
}

test("LFC-19: an agent terminal means started", async () => {
  const runningTerminal = {
    terminal: "agent",
    generation: 1,
    cols: 80,
    rows: 24,
    state: "running",
    exitCode: null,
  };
  const withTerminal = await makeLifecycleBench({
    supervisor: scriptWith(INSTANCE, [runningTerminal], {
      "term.open": [{ ok: { state: "done", result: true } }],
    }),
  });
  try {
    useCommands(withTerminal);
    const workspaceId = await withTerminal.addWorkspace({
      agentStartMark: "asked",
      supervisorInstance: INSTANCE,
    });
    const result = await startWorkspace(withTerminal.deps, workspaceId, "other_start");
    expect(result).toEqual(success({ state: "running" }));
    expect(withTerminal.read(workspaceId).agentStartMark).toBe("started");
    const calls = await withTerminal.received();
    expect(openedCalls(calls)).toHaveLength(0);
  } finally {
    await withTerminal.stop();
  }
});

test("LFC-20: the stored instance without a terminal gets the task prompt", async () => {
  const table: {
    mark: "none" | "asked" | "started";
    storedInstance: string | undefined;
    instance: string;
    agentTerminal: boolean;
    promptTyped: boolean;
    expected: AgentStartDecision;
  }[] = [];
  for (const mark of ["none", "asked", "started"] as const) {
    for (const same of [true, false]) {
      for (const agentTerminal of [true, false]) {
        for (const promptTyped of [true, false]) {
          const storedInstance = same ? INSTANCE : OTHER_INSTANCE;
          let expected: AgentStartDecision;
          if (agentTerminal) {
            expected = "already_started";
          } else if (mark === "none") {
            expected = "first";
          } else if (mark === "asked" && same) {
            expected = promptTyped ? "resume_then_lost_text" : "first";
          } else {
            expected = promptTyped ? "resume_then_lost_text" : "resume_then_first";
          }
          table.push({
            mark,
            storedInstance,
            instance: INSTANCE,
            agentTerminal,
            promptTyped,
            expected,
          });
        }
      }
    }
  }
  expect(table).toHaveLength(24);
  for (const row of table) {
    expect(decideAgentStart(row)).toBe(row.expected);
  }
  const bench = await makeLifecycleBench({
    supervisor: scriptWith(INSTANCE, [], {
      "term.open": [{ ok: { state: "done", result: true } }],
    }),
  });
  try {
    useCommands(bench);
    const workspaceId = await bench.addWorkspace({
      agentStartMark: "asked",
      supervisorInstance: INSTANCE,
    });
    const result = await startWorkspace(bench.deps, workspaceId, "other_start");
    expect(result).toEqual(success({ state: "running" }));
    const opened = openedCalls(await bench.received());
    expect(opened).toHaveLength(1);
    expect(opened[0]?.argv).toEqual(COMMANDS.first("Test task"));
  } finally {
    await bench.stop();
  }
});

test("LFC-21: a new instance first gets the command to continue", async () => {
  const bench = await makeLifecycleBench({
    supervisor: scriptWith(INSTANCE, [], {
      "term.open": [{ ok: { state: "done", result: true } }],
      "term.state": [{ ok: { state: "ended", exitCode: 0 } }],
      "term.close": [{ ok: { state: "done", result: true } }],
    }),
  });
  try {
    useCommands(bench);
    const workspaceId = await bench.addWorkspace({
      agentStartMark: "asked",
      supervisorInstance: OTHER_INSTANCE,
    });
    const result = await startWorkspace(bench.deps, workspaceId, "other_start");
    expect(result).toEqual(success({ state: "running" }));
    const opened = openedCalls(await bench.received());
    expect(opened).toHaveLength(1);
    expect(opened[0]?.argv).toEqual(COMMANDS.resume());
  } finally {
    await bench.stop();
  }
});

test("LFC-22: a program without a conversation then gets the task prompt", async () => {
  // The supervisor answers after 2 real seconds; the child process clock cannot be set.
  const bench = await makeLifecycleBench({
    supervisor: scriptWith(INSTANCE, [], {
      "term.open": [{ ok: { state: "done", result: true } }],
      "term.state": [
        { afterMs: 2000, ok: { state: "ended", exitCode: 1 } },
        { ok: { state: "ended", exitCode: 0 } },
      ],
      "term.close": [{ ok: { state: "done", result: true } }],
    }),
  });
  try {
    useCommands(bench);
    const workspaceId = await bench.addWorkspace({
      agentStartMark: "asked",
      supervisorInstance: OTHER_INSTANCE,
    });
    const result = await startWorkspace(bench.deps, workspaceId, "other_start");
    expect(result).toEqual(success({ state: "running" }));
    const opened = openedCalls(await bench.received());
    expect(opened).toHaveLength(2);
    expect(opened[0]?.argv).toEqual(COMMANDS.resume());
    expect(opened[1]?.argv).toEqual(COMMANDS.first("Test task"));
  } finally {
    await bench.stop();
  }

  const slow = await makeLifecycleBench({
    supervisor: scriptWith(INSTANCE, [], {
      "term.open": [{ ok: { state: "done", result: true } }],
      "term.state": [{ ok: { state: "running", exitCode: null } }],
    }),
  });
  try {
    useCommands(slow);
    const workspaceId = await slow.addWorkspace({
      agentStartMark: "asked",
      supervisorInstance: OTHER_INSTANCE,
    });
    const result = await advanceAfterFirstState(
      slow,
      startWorkspace(slow.deps, workspaceId, "other_start"),
    );
    expect(result).toEqual(success({ state: "running" }));
    const opened = openedCalls(await slow.received());
    expect(opened).toHaveLength(1);
    expect(opened[0]?.argv).toEqual(COMMANDS.resume());
  } finally {
    await slow.stop();
  }
});

test("LFC-23: a typed task prompt is not given again", async () => {
  const bench = await makeLifecycleBench({
    supervisor: scriptWith(INSTANCE, [], {
      "term.open": [{ ok: { state: "done", result: true } }],
      "term.state": [
        { ok: { state: "ended", exitCode: 1 } },
        { ok: { state: "ended", exitCode: 0 } },
      ],
      "term.close": [{ ok: { state: "done", result: true } }],
    }),
  });
  try {
    useCommands(bench);
    const workspaceId = await bench.addWorkspace({
      agentStartMark: "asked",
      supervisorInstance: OTHER_INSTANCE,
      lifecycle: {
        taskPrompt: "Test task",
        attempt: 1,
        adopted: false,
        promptTyped: true,
      },
    });
    const result = await startWorkspace(bench.deps, workspaceId, "other_start");
    expect(result).toEqual(success({ state: "running" }));
    const opened = openedCalls(await bench.received());
    expect(opened).toHaveLength(2);
    expect(opened[0]?.argv).toEqual(COMMANDS.resume());
    expect(opened[1]?.argv).toEqual(COMMANDS.first(LOST_CONVERSATION_TEXT));
  } finally {
    await bench.stop();
  }
});
