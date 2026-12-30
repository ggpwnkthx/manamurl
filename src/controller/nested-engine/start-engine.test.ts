import { expect, test } from "bun:test";
import { ABSENT, failure, success } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import {
  defaultScript,
  type ScriptedAnswer,
  type SupervisorScript,
} from "../../testing/test-supervisor";
import type { Audit, AuditTarget } from "../containers/startup-sequence";
import type { AgentCommands } from "../lifecycle/agent-start";
import { type StartStep, startWorkspace } from "../lifecycle/start";
import type { StartImages } from "../lifecycle/start-images";
import { makeStartSteps } from "../lifecycle/start-steps";

async function waitFor(condition: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 1_000_000; attempt++) {
    try {
      if (await condition()) {
        return;
      }
    } catch (error) {
      void error;
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  throw new Error("the condition did not become true");
}

function nestedSettings(networkMode: "open" | "public"): Record<string, unknown> {
  return {
    host: "local",
    harness: "claude",
    model: "default",
    nested: true,
    networkMode,
    allow: [],
    memoryMb: ABSENT,
    cpus: ABSENT,
    pids: 4096,
  };
}

async function addNestedWorkspace(
  bench: LifecycleBench,
  networkMode: "open" | "public",
): Promise<string> {
  return await bench.addWorkspace({
    startSettings: nestedSettings(networkMode),
    lifecycle: {
      taskPrompt: "Test task",
      attempt: 1,
      adopted: false,
      promptTyped: false,
      images: { workspace: "w1", helper: "h1", engine: "e1" },
    },
  });
}

function nestedScript(waitAnswers: ScriptedAnswer[]): SupervisorScript {
  return defaultScript({
    supports: ["engine.details"],
    answers: {
      "engine.wait": waitAnswers,
      "repo.init": [
        {
          ok: {
            state: "done",
            result: { head: "0".repeat(40), made: true },
          },
        },
      ],
      "term.open": [{ ok: { state: "done", result: true } }],
      "supervisor.log": [{ ok: { text: "" } }],
    },
  });
}

async function waitForEngineWait(bench: LifecycleBench, workspaceId: string): Promise<void> {
  await waitFor(async () => {
    const link = bench.deps.links.get(workspaceId);
    if (!link.found || link.item.status().state !== "open") {
      return false;
    }
    const calls = await bench.supervisor(workspaceId).received();
    return calls.some((call) => call.method === "engine.wait");
  });
}

test("NST-6: no second audit before the engine answers", async () => {
  const audits: AuditTarget[][] = [];
  const bench = await makeLifecycleBench({
    supervisor: nestedScript([{ afterMs: 100, ok: { ready: true } }]),
    audit: async (targets) => {
      audits.push(targets);
      return success(true);
    },
  });
  try {
    const workspaceId = await addNestedWorkspace(bench, "open");
    const starting = startWorkspace(bench.deps, workspaceId, "first_start");
    await waitForEngineWait(bench, workspaceId);
    expect(audits).toHaveLength(0);
    const result = await starting;
    expect(result).toEqual(success({ state: "running" }));
    expect(audits).toHaveLength(1);
  } finally {
    await bench.stop();
  }
});

test("NST-6: an engine that does not answer starts no agent", async () => {
  const answers: ScriptedAnswer[] = [
    { ok: { ready: false, cause: "no connection" } },
    { silent: true },
  ];
  for (const answer of answers) {
    const bench = await makeLifecycleBench({ supervisor: nestedScript([answer]) });
    try {
      const workspaceId = await addNestedWorkspace(bench, "open");
      const starting = startWorkspace(bench.deps, workspaceId, "first_start");
      if ("silent" in answer) {
        await waitForEngineWait(bench, workspaceId);
        bench.clock.advance(60_000);
      }
      const result = await starting;
      expect(result.kind).not.toBe("success");
      const received = await bench.received();
      expect(received.some((call) => call.method === "term.open")).toBe(false);
    } finally {
      await bench.stop();
    }
  }
});

test("ISO-22: a second audit that fails starts no agent", async () => {
  const audits: AuditTarget[][] = [];
  const bench = await makeLifecycleBench({
    supervisor: nestedScript([{ ok: { ready: true } }]),
    audit: async (targets) => {
      audits.push(targets);
      if (targets.some((target) => target.role === "engine")) {
        return failure("audit_failed", "devices");
      }
      return success(true);
    },
  });
  try {
    const workspaceId = await addNestedWorkspace(bench, "public");
    const result = await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(result.kind).not.toBe("success");
    expect(audits.some((targets) => targets.some((target) => target.role === "engine"))).toBe(true);
    expect(bench.read(workspaceId).state).toBe("error");
    const received = await bench.received();
    expect(received.some((call) => call.method === "term.open")).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("ISO-22 ISO-41: the second audit has all containers and a new report", async () => {
  const audits: AuditTarget[][] = [];
  const audit: Audit = async (targets) => {
    audits.push(targets);
    return success(true);
  };
  const images: StartImages = async (context) => {
    const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
    const saved = stored.found ? stored.item.lifecycle?.images : undefined;
    return success(saved ?? { workspace: "w1", helper: "h1", engine: "e1" });
  };
  const agent: AgentCommands = {
    first: () => ["bash"],
    resume: () => ["bash"],
    env: {},
    promptRoute: "terminal",
  };
  const steps: StartStep[] = makeStartSteps(images, agent, audit).map(
    (step): StartStep =>
      step.name === "repository" ? { name: step.name, run: async () => success(true) } : step,
  );
  const bench = await makeLifecycleBench({
    supervisor: nestedScript([{ afterMs: 100, ok: { ready: true } }]),
    steps,
  });
  try {
    const workspaceId = await addNestedWorkspace(bench, "public");
    const starting = startWorkspace(bench.deps, workspaceId, "first_start");
    await waitForEngineWait(bench, workspaceId);
    expect(audits).toHaveLength(1);
    const result = await starting;
    expect(result).toEqual(success({ state: "running" }));
    expect(audits).toHaveLength(2);
    expect(audits[1]?.map((target) => target.role)).toEqual(["workspace", "egress", "engine"]);
  } finally {
    await bench.stop();
  }
});
