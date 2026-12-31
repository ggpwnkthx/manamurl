import { describe, expect, test } from "bun:test";
import { DEFAULT_GLOBAL_SETTINGS } from "../../shared/global-settings";
import { type Known, known, notKnown } from "../../shared/known";
import { success, unknown } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import { TestClock } from "../../testing/test-clock";
import { controllerFiles } from "../data-model/controller-files";
import type { EngineAccess } from "../engine-results/engine";
import { makeMirror } from "../git-flow/mirror";
import type { HostFacts } from "../hosts/examination";
import type { HostStatus } from "../hosts/host-state";
import type { HostLoad } from "../hosts/load";
import { createImageBuilder } from "../images/image-builder";
import { productBuild } from "../images/product-build";
import { createWorkspace } from "./create-workspace";
import type { LifecycleHost, StartContext } from "./start";
import { productImages } from "./start-images";

function goodFacts(
  at: number,
  changes?: { mark?: Known<string>; seccomp?: Known<boolean> },
): HostFacts {
  return {
    engine: {
      kind: "podman",
      version: known("5.7.0", at),
      rootless: known(true, at),
      userNamespace: known(true, at),
      seccomp: changes?.seccomp ?? known(true, at),
      apparmor: known(false, at),
      selinux: known(false, at),
      volumeLocation: known("/var/lib/containers/storage/volumes", at),
      remoteClient: known(false, at),
    },
    system: {
      processor: known("x86_64", at),
      processors: known(4, at),
      memoryBytes: known(8 * 1024 ** 3, at),
      system: known("Ubuntu 24.04", at),
      podmanAppArmorProfile: known(false, at),
      maxUserNamespaces: known(10000, at),
      tunDevice: known("open", at),
      fuseDevice: known("open", at),
      kernelSeccomp: known(true, at),
      appArmorRestrictsUserNamespaces: known("no", at),
      endsProcessesAtLogout: known(false, at),
    },
    mark: changes?.mark ?? known("host-mark-1", at),
    at,
  };
}

function goodLoad(at: number, overrides?: Partial<HostLoad>): HostLoad {
  return {
    processorLoad: known(0.1, at),
    freeMemoryBytes: known(4 * 1024 ** 3, at),
    freeVolumeBytes: known(100 * 1024 ** 3, at),
    startsInProgress: 0,
    failedStarts: 0,
    ...overrides,
  };
}

function goodStatus(
  bench: LifecycleBench,
  changes?: {
    mark?: Known<string>;
    seccomp?: Known<boolean>;
    load?: HostLoad;
  },
): HostStatus {
  const at = bench.clock.now();
  return {
    state: "online",
    facts: goodFacts(at, changes),
    containers: known([], at),
    lastGoodCheck: at,
    load: changes?.load ?? goodLoad(at),
  };
}

function installHostStatus(bench: LifecycleBench, status: () => HostStatus): void {
  const hostOf = bench.deps.hostOf;
  bench.deps.hostOf = (hostId) => {
    const result = hostOf(hostId);
    if (result.kind !== "success") {
      return result;
    }
    return success({ ...result.value, status });
  };
}

function benchHost(bench: LifecycleBench): LifecycleHost {
  const result = bench.deps.hostOf(bench.hostId);
  if (result.kind !== "success") {
    throw new Error(`The bench host is not available: ${result.message}.`);
  }
  return result.value;
}

function createInput(bench: LifecycleBench): {
  projectId: string;
  hostId: string;
  taskPrompt: string;
} {
  return {
    projectId: bench.projectId,
    hostId: bench.hostId,
    taskPrompt: "Test task",
  };
}

async function makeBenchMirror(bench: LifecycleBench): Promise<void> {
  const project = bench.deps.projects.get(bench.projectId);
  if (!project.found) {
    throw new Error("The bench project is absent.");
  }
  const mirror = controllerFiles(bench.deps.dirs).mirror(bench.projectId);
  const made = await makeMirror(bench.clock, mirror, project.item.source);
  if (made.kind !== "success") {
    throw new Error(`The bench mirror could not be made: ${made.message}`);
  }
}

type CreateResult = Awaited<ReturnType<typeof createWorkspace>>;

function expectFailure(result: CreateResult): Extract<CreateResult, { kind: "failure" }> {
  expect(result.kind).toBe("failure");
  if (result.kind !== "failure") {
    throw new Error(`The start was not refused (${result.kind}).`);
  }
  return result;
}

async function waitForCall(
  fake: FakeEngine,
  matches: (call: { argv: string[]; stdin: string }) => boolean,
): Promise<void> {
  const deadline = Date.now() + 5000;
  while (!fake.calls().some(matches)) {
    if (Date.now() > deadline) {
      throw new Error(
        `The fake engine did not receive the expected call. Calls: ${JSON.stringify(fake.calls())}`,
      );
    }
    await Bun.sleep(1);
  }
}

describe("start refusal", () => {
  test("HST-43: a start continues without a load value", async () => {
    const bench = await makeLifecycleBench();
    try {
      const at = bench.clock.now();
      const load: HostLoad = goodLoad(at, {
        processorLoad: notKnown("the host did not give processor_load"),
        freeMemoryBytes: notKnown("the host did not give free_memory_bytes"),
        freeVolumeBytes: notKnown("the host did not give free_volume_bytes"),
      });
      const status = goodStatus(bench, { load });
      installHostStatus(bench, () => status);
      await makeBenchMirror(bench);

      if (status.load === undefined) {
        throw new Error("The test status has no load.");
      }
      expect(status.load.processorLoad.known).toBe(false);
      expect(status.load.freeMemoryBytes.known).toBe(false);
      expect(status.load.freeVolumeBytes.known).toBe(false);

      const result = await createWorkspace(bench.deps, createInput(bench));
      expect(result.kind).toBe("success");
      if (result.kind !== "success") {
        throw new Error(`The start failed: ${result.message}`);
      }
      expect(bench.read(result.value.workspaceId).state).toBe("running");
    } finally {
      await bench.stop();
    }
  });

  test("HST-53: a host whose mark is not known gets no object", async () => {
    const bench = await makeLifecycleBench();
    try {
      const status = goodStatus(bench, { mark: notKnown("the engine did not give its mark") });
      installHostStatus(bench, () => status);

      expect(status.facts?.mark.known).toBe(false);

      const result = expectFailure(await createWorkspace(bench.deps, createInput(bench)));
      expect(result.reason).toBe("mark_not_known");
      expect(bench.deps.store.list(workspaceKind)).toHaveLength(0);
      expect(bench.engine.calls()).toEqual([]);
    } finally {
      await bench.stop();
    }
  });

  test("HST-56: a host without seccomp gets no container", async () => {
    const bench = await makeLifecycleBench();
    try {
      const at = bench.clock.now();
      let seccomp: Known<boolean> = known(false, at);
      installHostStatus(bench, () => goodStatus(bench, { seccomp }));

      const firstStatus = goodStatus(bench, { seccomp });
      expect(firstStatus.facts?.engine.seccomp).toEqual(known(false, at));

      const absent = expectFailure(await createWorkspace(bench.deps, createInput(bench)));
      expect(absent.reason).toBe("seccomp_absent");
      expect(absent.message).toContain("seccomp");

      seccomp = notKnown("the engine did not say if seccomp is present");
      const secondStatus = goodStatus(bench, { seccomp });
      expect(secondStatus.facts?.engine.seccomp).toEqual(
        notKnown("the engine did not say if seccomp is present"),
      );

      const notKnownResult = expectFailure(await createWorkspace(bench.deps, createInput(bench)));
      expect(notKnownResult.reason).toBe("seccomp_not_known");
      expect(notKnownResult.message).toContain("seccomp");

      expect(bench.engine.calls()).toEqual([]);
    } finally {
      await bench.stop();
    }
  });

  test("ENG-11: a network that is not known is not made again", async () => {
    const bench = await makeLifecycleBench();
    try {
      const status = goodStatus(bench);
      installHostStatus(bench, () => status);
      await makeBenchMirror(bench);
      bench.engine.answer(["network", "ls"], unknown("timeout", "x"));
      bench.engine.answer(["inspect", "network"], unknown("timeout", "x"));

      const result = await createWorkspace(bench.deps, createInput(bench));
      expect(result.kind).not.toBe("success");

      const calls = bench.engine.calls();
      expect(calls.some((argv) => argv.join(" ").startsWith("network create"))).toBe(false);
    } finally {
      await bench.stop();
    }
  });

  test("ENG-11: an image that is not known is not built", async () => {
    const bench = await makeLifecycleBench();
    const fake = await makeFakeEngine("podman");
    try {
      const status = goodStatus(bench);
      installHostStatus(bench, () => status);
      const workspaceId = await bench.addWorkspace();
      const hostValue = benchHost(bench);
      const clock = new TestClock(1_000_000);
      const access: EngineAccess = {
        ...hostValue.access,
        program: fake.program,
        clock,
        route: { kind: "local" },
      };
      const host: LifecycleHost = {
        ...hostValue,
        access,
        status: () => status,
      };
      fake.setRules([
        {
          match: ["image", "inspect"],
          answer: { hang: true },
        },
      ]);

      const context: StartContext = {
        workspaceId,
        kind: "first_start",
        signal: new AbortController().signal,
        deps: bench.deps,
        host,
        before: { main: "absent" },
        keep: false,
        targets: [],
      };
      const images = productImages(createImageBuilder(), (given) =>
        productBuild(DEFAULT_GLOBAL_SETTINGS, [], given.engine.facts.architecture),
      );

      const pending = images(context);
      await waitForCall(fake, (call) => call.argv[0] === "image" && call.argv[1] === "inspect");
      clock.advance(60000);
      const result = await pending;

      expect(result.kind).toBe("unknown");
      expect(fake.calls().some((call) => call.argv[0] === "build")).toBe(false);
    } finally {
      fake.remove();
      await bench.stop();
    }
  });
});
