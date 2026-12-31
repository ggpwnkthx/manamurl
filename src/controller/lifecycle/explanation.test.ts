import { expect, test } from "bun:test";
import { assertNever } from "../../shared/bug";
import { known } from "../../shared/known";
import { failure, type Outcome, success } from "../../shared/outcome";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import { workspaceNames } from "../data-model/object-names";
import type { HostFacts } from "../hosts/examination";
import { type StartStep, startWorkspace } from "./start";

const FIXED_LOAD = "processor_load=0.5\nfree_memory_bytes=209715200\nfree_volume_bytes=314572800\n";

function withFixedLoad(
  bench: LifecycleBench,
  onStatus?: () => void,
): { statusCalls: () => number } {
  const original = bench.deps.hostOf;
  const at = bench.clock.now();
  const facts: HostFacts = {
    engine: {
      kind: "podman",
      version: known("5.7.0", at),
      rootless: known(true, at),
      userNamespace: known(true, at),
      seccomp: known(true, at),
      apparmor: known(false, at),
      selinux: known(false, at),
      volumeLocation: known("/var/lib/containers", at),
      remoteClient: known(false, at),
    },
    system: {
      processor: known("x86_64", at),
      processors: known(4, at),
      memoryBytes: known(8_000_000_000, at),
      system: known("linux 6", at),
      podmanAppArmorProfile: known(false, at),
      maxUserNamespaces: known(1000, at),
      tunDevice: known("open", at),
      fuseDevice: known("open", at),
      kernelSeccomp: known(true, at),
      appArmorRestrictsUserNamespaces: known("no", at),
      endsProcessesAtLogout: known(false, at),
    },
    mark: known("host-mark", at),
    at,
  };
  let calls = 0;
  bench.deps.hostOf = (hostId) => {
    const result = original(hostId);
    switch (result.kind) {
      case "success": {
        const host = result.value;
        return success({
          ...host,
          access: {
            ...host.access,
            route: {
              kind: "shell",
              prefix: ["sh", "-c", 'printf "%s" "$LOAD_ANSWER"', "sh"],
              env: { LOAD_ANSWER: FIXED_LOAD },
            },
          },
          status: () => {
            calls += 1;
            onStatus?.();
            return { ...host.status(), facts };
          },
        });
      }
      case "failure":
      case "unknown":
        return result;
      default:
        return assertNever(result);
    }
  };
  return { statusCalls: () => calls };
}

function failingStep(name: StartStep["name"], message: string): StartStep {
  return {
    name,
    run: async (): Promise<Outcome<true>> => failure("refused", message),
  };
}

test("LFC-37: the explanation has the parts of table 4", async () => {
  const lines = Array.from({ length: 100 }, (_, index) =>
    index === 99 ? "x".repeat(1000) : `line ${index + 1}`,
  );
  let bench: LifecycleBench | undefined;
  const steps: StartStep[] = [
    {
      name: "containers",
      run: async (context): Promise<Outcome<true>> => {
        if (bench === undefined) {
          return failure("refused", "the bench is not ready");
        }
        const names = workspaceNames(context.workspaceId);
        await bench.engine.change([
          "create",
          "--name",
          names.main,
          "--label",
          `manamurl.workspace=${context.workspaceId}`,
          "w1",
        ]);
        bench.engine.setContainer(names.main, { running: false, exitCode: 137 });
        bench.engine.answer(["logs"], success({ stdout: lines.join("\n"), stderr: "" }));
        return failure("refused", "the main container exited");
      },
    },
  ];
  const made = await makeLifecycleBench({ steps });
  bench = made;
  try {
    withFixedLoad(made);
    const workspaceId = await made.addWorkspace();
    const result = await startWorkspace(made.deps, workspaceId, "first_start");
    expect(result.kind).toBe("failure");
    const explanation = made.read(workspaceId).explanation;
    expect(explanation).toBeDefined();
    if (explanation === undefined) {
      return;
    }
    const part1 = explanation.indexOf(
      "The start failed in the step containers: the main container exited",
    );
    const part2 = explanation.indexOf("Step: containers. The controller waited 0 seconds.");
    const part4 = explanation.indexOf("Container: stopped, exit code 137");
    const part6 = explanation.indexOf(
      "Host: 0 starts in progress, load 0.5, free memory 200 MiB, free space 300 MiB",
    );
    const part7 = explanation.indexOf("Last output:");
    expect(part1).toBeGreaterThanOrEqual(0);
    expect(part2).toBeGreaterThan(part1);
    expect(part4).toBeGreaterThan(part2);
    expect(part6).toBeGreaterThan(part4);
    expect(part7).toBeGreaterThan(part6);
    const output = explanation.slice(part7 + "Last output:\n".length);
    const outputLines = output.split("\n");
    expect(outputLines.length).toBeLessThanOrEqual(40);
    for (const line of outputLines) {
      expect(line.length).toBeLessThanOrEqual(300);
    }
    expect(output.length).toBeLessThanOrEqual(6000);
    expect(output).toContain("x".repeat(300));
    expect(output).toContain("line 99");
    expect(output).not.toContain("line 60");
  } finally {
    await made.stop();
  }
});

test("LFC-37: the last output has the standard error of the container", async () => {
  const bench = await makeLifecycleBench({
    steps: [
      {
        name: "containers",
        run: async (context): Promise<Outcome<true>> => {
          const names = workspaceNames(context.workspaceId);
          await context.host.engine.change([
            "create",
            "--name",
            names.main,
            "--label",
            `manamurl.workspace=${context.workspaceId}`,
            "w1",
          ]);
          return failure("refused", "the main container exited");
        },
      },
    ],
  });
  try {
    bench.engine.answer(
      ["logs"],
      success({ stdout: "out line", stderr: "the socket is in use\n" }),
    );
    const workspaceId = await bench.addWorkspace();
    await startWorkspace(bench.deps, workspaceId, "first_start");
    const explanation = bench.read(workspaceId).explanation ?? "";
    expect(explanation).toContain("Last output:\nout line\nthe socket is in use");
  } finally {
    await bench.stop();
  }
});

test("LFC-37: part 3 is absent if part 1 contains it", async () => {
  const bench = await makeLifecycleBench({
    steps: [failingStep("containers", "no space left")],
  });
  try {
    const workspaceId = await bench.addWorkspace();
    await startWorkspace(bench.deps, workspaceId, "first_start");
    const explanation = bench.read(workspaceId).explanation ?? "";
    const occurrences = explanation.split("no space left").length - 1;
    expect(occurrences).toBe(1);
  } finally {
    await bench.stop();
  }
});

test("LFC-38: reads without an answer do not hold the explanation", async () => {
  let bench: LifecycleBench | undefined;
  let holdsSet: () => void = () => {};
  const ready = new Promise<void>((resolve) => {
    holdsSet = resolve;
  });
  const steps: StartStep[] = [
    {
      name: "containers",
      run: async (context): Promise<Outcome<true>> => {
        if (bench === undefined) {
          return failure("refused", "the bench is not ready");
        }
        const names = workspaceNames(context.workspaceId);
        bench.engine.hold(["inspect", "container", names.main]);
        bench.engine.hold(["logs"]);
        holdsSet();
        return failure("refused", "the step failed");
      },
    },
  ];
  const made = await makeLifecycleBench({ steps });
  bench = made;
  try {
    const workspaceId = await made.addWorkspace();
    const starting = startWorkspace(made.deps, workspaceId, "first_start");
    await ready;
    for (let index = 0; index < 200; index++) {
      if (made.engine.calls().some((call) => call[0] === "logs")) {
        break;
      }
      await Promise.resolve();
    }
    expect(made.engine.calls().some((call) => call[0] === "logs")).toBe(true);
    made.clock.advance(6000);
    await starting;
    const explanation = made.read(workspaceId).explanation ?? "";
    expect(explanation).toContain("The state of the container is not known: time limit");
    expect(explanation).toContain("Last output: not readable: time limit");
  } finally {
    await made.stop();
  }
});

test("LFC-39: a fault in the explanation gives the error text", async () => {
  const bench = await makeLifecycleBench({
    steps: [failingStep("containers", "the failed step error")],
  });
  try {
    let statusCalls = 0;
    const original = bench.deps.hostOf;
    bench.deps.hostOf = (hostId) => {
      const result = original(hostId);
      switch (result.kind) {
        case "success": {
          const host = result.value;
          return success({
            ...host,
            status: () => {
              statusCalls += 1;
              if (statusCalls >= 2) {
                throw new Error("the status read failed");
              }
              return host.status();
            },
          });
        }
        case "failure":
        case "unknown":
          return result;
        default:
          return assertNever(result);
      }
    };
    // The step itself reads the status once, so collectFacts gets the second call.
    bench.deps.steps = [
      {
        name: "containers",
        run: async (context): Promise<Outcome<true>> => {
          context.host.status();
          return failure("refused", "the failed step error");
        },
      },
    ];
    const workspaceId = await bench.addWorkspace();
    await startWorkspace(bench.deps, workspaceId, "first_start");
    expect(statusCalls).toBeGreaterThanOrEqual(2);
    expect(bench.read(workspaceId).explanation).toBe("the failed step error");
  } finally {
    await bench.stop();
  }
});

test("LFC-40: the explanation stays with the state error", async () => {
  const bench = await makeLifecycleBench({
    steps: [failingStep("containers", "the start failed")],
  });
  try {
    const workspaceId = await bench.addWorkspace();
    await startWorkspace(bench.deps, workspaceId, "first_start");
    const explanation = bench.read(workspaceId).explanation;
    expect(explanation).toBeDefined();
    await bench.restartController();
    const record = bench.read(workspaceId);
    expect(record.state).toBe("error");
    expect(record.explanation).toBe(explanation);
  } finally {
    await bench.stop();
  }
});
