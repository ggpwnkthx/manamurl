import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failure } from "../../shared/outcome";
import { failedStartKind } from "../../shared/records/runs";
import { makeLifecycleBench, runControllerChild } from "../../testing/lifecycle-bench";
import { defaultScript, type SupervisorScript } from "../../testing/test-supervisor";
import { type AgentCommands, runAgentStep } from "./agent-start";
import { continueInterruptedStarts } from "./interrupted-start";

function continuationScript(): SupervisorScript {
  return defaultScript({
    answers: {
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
      "repo.init": [
        {
          ok: {
            state: "done",
            result: { head: "0".repeat(40), made: true },
          },
        },
      ],
      "term.open": [{ ok: { state: "done", result: true } }],
    },
  });
}

function agentOpens(received: readonly { method: string; params: unknown }[]): unknown[] {
  return received
    .filter((call) => {
      if (call.method !== "term.open" || call.params === null || typeof call.params !== "object") {
        return false;
      }
      return "terminal" in call.params && call.params.terminal === "agent";
    })
    .map((call) => call.params);
}

const PROMPT_AGENT: AgentCommands = {
  first: (text) => ["test-agent.sh", text],
  resume: () => ["test-agent.sh", "--continue"],
  env: {},
  promptRoute: "argument",
};

test("LFC-17: a new controller continues a start", async () => {
  const bench = await makeLifecycleBench({ supervisor: continuationScript() });
  try {
    const workspaceId = await bench.addWorkspace({ state: "creating", agentStartMark: "none" });
    expect(bench.read(workspaceId).state).toBe("creating");
    expect(bench.read(workspaceId).agentStartMark).toBe("none");
    const agentIndex = bench.deps.steps.findIndex((step) => step.name === "agent");
    expect(agentIndex).toBeGreaterThanOrEqual(0);
    bench.deps.steps.splice(agentIndex, 1, {
      name: "agent",
      run: async (context) => await runAgentStep(context, PROMPT_AGENT),
    });

    await continueInterruptedStarts(bench.deps, bench.hostId);

    const opened = agentOpens(await bench.received());
    expect(opened).toHaveLength(1);
    expect((opened[0] as { argv: string[] }).argv).toEqual(PROMPT_AGENT.first("Test task"));
    expect(bench.read(workspaceId).state).toBe("running");
  } finally {
    await bench.stop();
  }
});

test("LFC-18: the end of the controller records no failed start", async () => {
  for (const word of ["create", "repo.init", "term.open"]) {
    const directory = await mkdtemp(join(tmpdir(), "manamurl-interrupted-start-"));
    try {
      const setup = await makeLifecycleBench({ directory });
      let workspaceId: string;
      try {
        workspaceId = await setup.addWorkspace();
      } finally {
        await setup.stop();
      }
      const child = runControllerChild(directory, ["--hold", word, "start", workspaceId]);
      try {
        await child.waitFor("held");
        await child.kill();
      } finally {
        await child.kill();
      }

      const bench = await makeLifecycleBench({ directory });
      try {
        bench.setSupervisor(continuationScript());
        await continueInterruptedStarts(bench.deps, bench.hostId);
        expect(bench.read(workspaceId).state).toBe("running");
        expect(bench.deps.store.list(failedStartKind)).toHaveLength(0);
      } finally {
        await bench.stop();
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test("LFC-45: a host without an answer holds the start", async () => {
  const bench = await makeLifecycleBench({ supervisor: continuationScript() });
  try {
    const workspaceId = await bench.addWorkspace({ state: "creating" });
    const originalHostOf = bench.deps.hostOf;
    bench.deps.hostOf = () => failure("host_not_online", "The host is not online.");

    const continuing = continueInterruptedStarts(bench.deps, bench.hostId);
    bench.clock.advance(300000);
    await continuing;

    expect(bench.read(workspaceId).state).toBe("creating");
    expect(bench.deps.store.list(failedStartKind)).toHaveLength(0);

    bench.deps.hostOf = originalHostOf;
    await continueInterruptedStarts(bench.deps, bench.hostId);
    expect(bench.read(workspaceId).state).toBe("running");
  } finally {
    await bench.stop();
  }
});

test("LFC-46: a continued start is the same attempt", async () => {
  const bench = await makeLifecycleBench({ supervisor: continuationScript() });
  try {
    const workspaceId = await bench.addWorkspace({ state: "creating" });
    expect(bench.read(workspaceId).lifecycle?.attempt).toBe(1);
    await continueInterruptedStarts(bench.deps, bench.hostId);
    expect(bench.read(workspaceId).lifecycle?.attempt).toBe(1);
    expect(bench.read(workspaceId).state).toBe("running");
  } finally {
    await bench.stop();
  }
});
