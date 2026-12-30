import { expect, test } from "bun:test";
import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import { workspaceNames } from "../data-model/object-names";
import { continueStopping } from "./failed-start";
import { type StartStep, startWorkspace } from "./start";

function stoppingLifecycle(stopCause: "failed_start" | "stop_command" | "removal_command") {
  return {
    taskPrompt: "Test task",
    attempt: 1,
    adopted: false,
    promptTyped: false,
    stopCause,
  };
}

test("LFC-44: a create without an answer ends the start", async () => {
  let bench: LifecycleBench | undefined;
  const steps: StartStep[] = [
    {
      name: "containers",
      run: async (context): Promise<Outcome<true>> => {
        if (bench === undefined) {
          return failure("refused", "the bench is not ready");
        }
        const names = workspaceNames(context.workspaceId);
        bench.engine.answer(["create"], unknown("no_answer", "the create gave no answer"));
        bench.engine.answer(["stop"], unknown("no_answer", "the stop gave no answer"));
        bench.engine.answer(
          ["inspect", "container"],
          unknown("no_answer", "the inspect gave no answer"),
          1,
        );
        const created = await context.host.engine.change([
          "create",
          "--name",
          names.main,
          "--label",
          `manamurl.workspace=${context.workspaceId}`,
          "w1",
        ]);
        switch (created.kind) {
          case "success":
            return failure("refused", "the create succeeded in this test");
          case "failure":
            return failure(created.reason, created.message, created.externalText);
          case "unknown":
            return unknown(created.cause, created.message, created.externalText);
          default:
            return assertNever(created);
        }
      },
    },
  ];
  const made = await makeLifecycleBench({ steps });
  bench = made;
  try {
    const workspaceId = await made.addWorkspace();
    const names = workspaceNames(workspaceId);
    const started = await startWorkspace(made.deps, workspaceId, "first_start");
    expect(started.kind).toBe("unknown");
    expect(made.read(workspaceId).state).toBe("stopping");

    const inspected = await made.engine.inspect("container", names.main);
    expect(inspected).toEqual(success({ found: false }));

    const continued = await continueStopping(made.deps, workspaceId);
    expect(continued).toEqual(success({ state: "error" }));
    expect(made.read(workspaceId).state).toBe("error");
  } finally {
    await made.stop();
  }
});

test("LFC-4: a stop without an answer does not give error or stopped", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({
      state: "stopping",
      lifecycle: stoppingLifecycle("failed_start"),
    });
    bench.engine.answer(["ps"], unknown("no_answer", "the list gave no answer"));
    bench.engine.answer(["stop"], unknown("no_answer", "the stop gave no answer"));
    bench.engine.answer(
      ["inspect", "container"],
      unknown("no_answer", "the inspect gave no answer"),
    );
    for (let call = 0; call < 3; call++) {
      const result = await continueStopping(bench.deps, workspaceId);
      expect(result.kind).toBe("unknown");
      expect(bench.read(workspaceId).state).toBe("stopping");
    }
  } finally {
    await bench.stop();
  }
});

test("LFC-4: a container that still runs keeps stopping", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({
      state: "stopping",
      lifecycle: stoppingLifecycle("stop_command"),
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
    bench.engine.answer(["stop"], failure("refused", "cannot stop"));
    const result = await continueStopping(bench.deps, workspaceId);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("still_running");
      expect(result.message).toBe("cannot stop");
    }
    expect(bench.read(workspaceId).state).toBe("stopping");
  } finally {
    await bench.stop();
  }
});

test("LFC-4: running comes only after the last step", async () => {
  let markStarted: () => void = () => {};
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const steps: StartStep[] = [
    {
      name: "images",
      run: async (): Promise<Outcome<true>> => success(true),
    },
    {
      name: "containers",
      run: async (): Promise<Outcome<true>> => {
        markStarted();
        await held;
        return success(true);
      },
    },
  ];
  const bench = await makeLifecycleBench({ steps });
  try {
    const workspaceId = await bench.addWorkspace();
    const starting = startWorkspace(bench.deps, workspaceId, "first_start");
    await started;
    expect(bench.read(workspaceId).state).toBe("creating");
    release();
    const result = await starting;
    expect(result).toEqual(success({ state: "running" }));
    expect(bench.read(workspaceId).state).toBe("running");
  } finally {
    await bench.stop();
  }
});
