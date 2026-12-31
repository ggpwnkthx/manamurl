import { expect, test } from "bun:test";
import { failure, type Outcome, success } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { failedStartKind } from "../../shared/records/runs";
import { makeLifecycleBench, setBenchOwner } from "../../testing/lifecycle-bench";
import { defaultScript, type SupervisorScript } from "../../testing/test-supervisor";
import { workspaceNames } from "../data-model/object-names";
import { continueInterruptedStarts } from "./interrupted-start";
import { type StartStep, startWorkspace } from "./start";
import { stopWorkspace } from "./stop";

const STEP_NAMES: readonly StartStep["name"][] = [
  "images",
  "repository",
  "containers",
  "audit",
  "checkout",
  "nested_engine",
  "setup",
  "agent",
];

async function waitFor(condition: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    if (await condition()) {
      return;
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  throw new Error("the condition did not become true");
}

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

test("LFC-25: a stop during each step ends the start", async () => {
  for (const heldName of STEP_NAMES) {
    let markHeld: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      markHeld = resolve;
    });
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const steps: StartStep[] = STEP_NAMES.map((name) => ({
      name,
      run: async (): Promise<Outcome<true>> => {
        if (name === heldName) {
          markHeld();
          await released;
        }
        return success(true);
      },
    }));
    const bench = await makeLifecycleBench({ steps });
    try {
      const workspaceId = await bench.addWorkspace();
      const states: string[] = [];
      const store = bench.deps.store;
      const originalTransact = store.transact.bind(store);
      store.transact = async (change, options) => {
        const result = await originalTransact(change, options);
        const state = bench.read(workspaceId).state;
        if (states[states.length - 1] !== state) {
          states.push(state);
        }
        return result;
      };

      const starting = startWorkspace(bench.deps, workspaceId, "first_start");
      await held;
      expect(bench.read(workspaceId).state).toBe("creating");

      const stopping = stopWorkspace(bench.deps, workspaceId);
      release();
      const [started, stopped] = await Promise.all([starting, stopping]);

      expect(started).toEqual(failure("ended_by_command", "A command ended the start."));
      expect(stopped).toEqual(success({ state: "stopped" }));
      expect(states).toEqual(["creating", "stopping", "stopped"]);
      expect(bench.read(workspaceId).state).toBe("stopped");
      expect(bench.deps.store.list(failedStartKind)).toHaveLength(0);
      expect(bench.read(workspaceId).explanation).toBeUndefined();
    } finally {
      await bench.stop();
    }
  }
});

test("LFC-25: a stop during the first build of a workspace", async () => {
  let markHeld: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    markHeld = resolve;
  });
  let calls = 0;
  const steps: StartStep[] = [
    {
      name: "images",
      run: async (context): Promise<Outcome<true>> => {
        calls += 1;
        if (calls === 1) {
          markHeld();
          await new Promise<void>((resolve) => {
            if (context.signal.aborted) {
              resolve();
              return;
            }
            context.signal.addEventListener("abort", () => resolve(), { once: true });
          });
        }
        return success(true);
      },
    },
  ];
  const bench = await makeLifecycleBench({ steps });
  try {
    const workspaceId = await bench.addWorkspace({ state: "creating", agentStartMark: "none" });
    const stored = bench.deps.store.get(workspaceKind, [workspaceId]);
    if (stored.found && stored.item.lifecycle !== undefined) {
      const lifecycle = { ...stored.item.lifecycle };
      delete lifecycle.images;
      await bench.deps.store.put(workspaceKind, { ...stored.item, lifecycle });
    }
    await setBenchOwner(bench, workspaceId, "absent");

    const starting = startWorkspace(bench.deps, workspaceId, "first_start");
    await held;
    expect(bench.read(workspaceId).state).toBe("creating");

    const stopping = stopWorkspace(bench.deps, workspaceId);
    const [started, stopped] = await Promise.all([starting, stopping]);
    expect(started).toEqual(failure("ended_by_command", "A command ended the start."));
    expect(stopped).toEqual(success({ state: "stopped" }));
    expect(bench.read(workspaceId).state).toBe("stopped");

    const startedAgain = await startWorkspace(bench.deps, workspaceId, "other_start");
    expect(startedAgain).toEqual(success({ state: "running" }));
    expect(bench.read(workspaceId).state).toBe("running");
  } finally {
    await bench.stop();
  }
});

test("LFC-25: a container that a late create made is stopped", async () => {
  let workspaceId = "";
  const steps: StartStep[] = [
    {
      name: "containers",
      run: async (context): Promise<Outcome<true>> => {
        const names = workspaceNames(context.workspaceId);
        const created = await context.host.engine.change([
          "create",
          "--name",
          names.main,
          "--label",
          `manamurl.workspace=${context.workspaceId}`,
          "w1",
        ]);
        if (created.kind === "success") {
          return success(true);
        }
        return created;
      },
    },
  ];
  const bench = await makeLifecycleBench({ steps });
  try {
    workspaceId = await bench.addWorkspace();
    const names = workspaceNames(workspaceId);
    const releaseCreate = bench.engine.hold(["create", "--name", names.main]);
    const releaseStop = bench.engine.hold(["stop"]);

    const starting = startWorkspace(bench.deps, workspaceId, "first_start");
    await waitFor(() =>
      bench.engine.calls().some((call) => call[0] === "create" && call.includes(names.main)),
    );
    const stopping = stopWorkspace(bench.deps, workspaceId);
    await waitFor(() => bench.read(workspaceId).state === "stopping");

    releaseCreate();
    await waitFor(() => bench.engine.calls().some((call) => call[0] === "stop"));
    expect(bench.read(workspaceId).state).toBe("stopping");
    const present = await bench.engine.inspect("container", names.main);
    expect(present.kind).toBe("success");
    if (present.kind === "success") {
      expect(present.value.found).toBe(true);
    }

    releaseStop();
    const [started, stopped] = await Promise.all([starting, stopping]);
    expect(started).toEqual(failure("ended_by_command", "A command ended the start."));
    expect(stopped).toEqual(success({ state: "stopped" }));
    expect(bench.read(workspaceId).state).toBe("stopped");
  } finally {
    await bench.stop();
  }
});

test("LFC-25: a stop during a continued start", async () => {
  let markHeld: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    markHeld = resolve;
  });
  let release: () => void = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const steps: StartStep[] = [
    {
      name: "checkout",
      run: async (): Promise<Outcome<true>> => {
        markHeld();
        await released;
        return success(true);
      },
    },
  ];
  const bench = await makeLifecycleBench({
    steps,
    supervisor: continuationScript(),
  });
  try {
    const workspaceId = await bench.addWorkspace({
      state: "creating",
      agentStartMark: "none",
    });
    const continuing = continueInterruptedStarts(bench.deps, bench.hostId);
    await held;
    const stopped = await stopWorkspace(bench.deps, workspaceId);
    release();
    await continuing;

    expect(stopped).toEqual(success({ state: "stopped" }));
    expect(bench.read(workspaceId).state).toBe("stopped");
    expect(bench.deps.store.list(failedStartKind)).toHaveLength(0);
  } finally {
    await bench.stop();
  }
});
