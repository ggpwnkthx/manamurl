import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failure, success } from "../../shared/outcome";
import { makeLifecycleBench, runControllerChild } from "../../testing/lifecycle-bench";
import {
  defaultScript,
  type ScriptedAnswer,
  type SupervisorScript,
} from "../../testing/test-supervisor";
import type { StoreFaults } from "../store/faults";
import { type AgentCommands, runAgentStep, setAgentStartMark } from "./agent-start";
import { type StartStep, startWorkspace } from "./start";

function scriptWith(answers: Record<string, ScriptedAnswer[]>): SupervisorScript {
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
      "term.state": [{ ok: { state: "ended", exitCode: 0 } }],
      ...answers,
    },
  });
}

test("LFC-14: the store has asked and the instance before the command", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-agent-start-"));
  try {
    const setup = await makeLifecycleBench({ directory });
    let firstId: string;
    let secondId: string;
    try {
      firstId = await setup.addWorkspace();
      secondId = await setup.addWorkspace({ agentStartMark: "started" });
    } finally {
      await setup.stop();
    }
    const firstChild = runControllerChild(directory, ["--hold", "term.open", "start", firstId]);
    try {
      await firstChild.waitFor("held");
      await firstChild.kill();
    } finally {
      await firstChild.kill();
    }
    const secondChild = runControllerChild(directory, ["--hold", "term.open", "start", secondId]);
    try {
      await secondChild.waitFor("held");
      await secondChild.kill();
    } finally {
      await secondChild.kill();
    }
    const verify = await makeLifecycleBench({ directory });
    try {
      const first = verify.read(firstId);
      expect(first.agentStartMark).toBe("asked");
      expect(first.supervisorInstance).toBe("a".repeat(32));
      expect(first.lifecycle?.agentOp).toMatch(/^[0-9a-f]{32}$/);
      const second = verify.read(secondId);
      expect(second.agentStartMark).toBe("started");
      expect(second.supervisorInstance).toBe("a".repeat(32));
      expect(second.lifecycle?.agentOp).toMatch(/^[0-9a-f]{32}$/);
    } finally {
      await verify.stop();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("LFC-16: a later start tells the program to continue", async () => {
  const commands: AgentCommands = {
    first: (text) => ["test-agent.sh", text],
    resume: () => ["test-agent.sh", "--continue"],
    env: {},
    promptRoute: "argument",
  };
  const bench = await makeLifecycleBench({
    supervisor: scriptWith({
      "term.open": [{ ok: { state: "done", result: true } }],
    }),
  });
  try {
    const workspaceId = await bench.addWorkspace({ agentStartMark: "started" });
    const steps: StartStep[] = bench.deps.steps.map((step) =>
      step.name === "agent"
        ? { name: "agent", run: async (context) => await runAgentStep(context, commands) }
        : step,
    );
    bench.deps.steps.splice(0, bench.deps.steps.length, ...steps);
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result).toEqual(success({ state: "running" }));
    const opened = (await bench.received()).filter((call) => {
      if (call.method !== "term.open" || call.params === null || typeof call.params !== "object") {
        return false;
      }
      return "terminal" in call.params && call.params.terminal === "agent";
    });
    expect(opened).toHaveLength(1);
    const params = opened[0]?.params as { argv: string[] };
    expect(params.argv).toEqual(commands.resume());
    expect(params.argv).not.toContain("Test task");
  } finally {
    await bench.stop();
  }
});

test("LFC-42: the mark never goes back to none", async () => {
  const bench = await makeLifecycleBench({
    supervisor: scriptWith({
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
    }),
  });
  try {
    const workspaceId = await bench.addWorkspace();
    let failAudit = false;
    const auditIndex = bench.deps.steps.findIndex((step) => step.name === "audit");
    expect(auditIndex).toBeGreaterThanOrEqual(0);
    if (auditIndex >= 0) {
      bench.deps.steps.splice(auditIndex, 1, {
        name: "audit",
        run: async () => (failAudit ? failure("refused", "audit failed") : success(true)),
      });
    }
    const marks: string[] = [];
    const first = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(first).toEqual(success({ state: "running" }));
    marks.push(bench.read(workspaceId).agentStartMark);
    failAudit = true;
    const failed = await startWorkspace(bench.deps, workspaceId, "other_start");
    expect(failed.kind).toBe("failure");
    marks.push(bench.read(workspaceId).agentStartMark);
    failAudit = false;
    const further = await startWorkspace(bench.deps, workspaceId, "other_start");
    expect(further).toEqual(success({ state: "running" }));
    marks.push(bench.read(workspaceId).agentStartMark);
    for (const mark of marks) {
      expect(["asked", "started"]).toContain(mark);
    }
    expect(bench.read(workspaceId).agentStartMark).toBe("started");
    await expect(setAgentStartMark(bench.deps, workspaceId, "asked")).rejects.toThrow(
      "The agent-start mark cannot go back to asked after started.",
    );
  } finally {
    await bench.stop();
  }
});

test("LFC-14: a mark that the store refuses stops the start", async () => {
  const faults: StoreFaults = {};
  const bench = await makeLifecycleBench({
    faults,
    supervisor: scriptWith({
      "term.open": [{ ok: { state: "done", result: true } }],
    }),
  });
  try {
    const workspaceId = await bench.addWorkspace();
    const setupIndex = bench.deps.steps.findIndex((step) => step.name === "setup");
    expect(setupIndex).toBeGreaterThanOrEqual(0);
    if (setupIndex >= 0) {
      bench.deps.steps.splice(setupIndex, 1, {
        name: "setup",
        run: async () => {
          faults.refuseCommit = true;
          return success(true);
        },
      });
    }
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result.kind).not.toBe("success");
    const agentOpens = (await bench.received()).filter((call) => {
      if (call.method !== "term.open" || call.params === null || typeof call.params !== "object") {
        return false;
      }
      return "terminal" in call.params && call.params.terminal === "agent";
    });
    expect(agentOpens).toHaveLength(0);
  } finally {
    await bench.stop();
  }
});
