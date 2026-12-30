import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ErrorBody } from "../../shared/errors/error-message";
import { makeLifecycleBench, setBenchOwner } from "../../testing/lifecycle-bench";
import { defaultScript } from "../../testing/test-supervisor";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { connectLifecycle } from "./host-events";
import { stopWorkspace } from "./stop";

const OTHER_OWNER = {
  controllerId: "b".repeat(32),
  controllerName: "the other controller",
};
const READ_COMMANDS: ReadonlySet<string> = new Set(["ps", "inspect", "version"]);

function mainContainer(workspaceId: string, running: boolean): ContainerData {
  const names = workspaceNames(workspaceId);
  return {
    id: "1".repeat(64),
    name: names.main,
    labels: { "manamurl.workspace": workspaceId },
    running,
    image: "w1",
    state: running ? "running" : "exited",
    mounts: [],
    addresses: [],
    raw: {
      State: {
        Running: running,
        OOMKilled: false,
      },
    },
  };
}

async function waitFor(condition: () => boolean | Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 10_000; attempt++) {
    if (await condition()) {
      return;
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  throw new Error("the condition did not become true");
}

test("STO-51: the person gets one message", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-lost-ownership-"));
  const bench = await makeLifecycleBench({ directory });
  const lifecycle = connectLifecycle(bench.deps);
  const raised: { key: string; error: ErrorBody }[] = [];
  const removeListener = bench.deps.problems.onChange((event) => {
    if (event.kind === "raised") {
      raised.push({ key: event.problem.key, error: event.problem.error });
    }
  });
  try {
    const byEvent = await bench.addWorkspace({ state: "running" });
    const connected = await bench.deps.links.connect(byEvent);
    expect(connected.kind).toBe("success");
    await bench.supervisor(byEvent).send({
      event: "ownership",
      data: { owner: OTHER_OWNER },
    });
    await waitFor(() => bench.read(byEvent).lifecycle?.adopted === true);

    const byRefusal = await bench.addWorkspace({ state: "running" });
    bench.setSupervisor(
      defaultScript({
        answers: {
          hello: [
            {
              ok: {
                access: "none",
                protocol: 1,
                owner: OTHER_OWNER,
                ownerConnected: false,
              },
            },
          ],
        },
      }),
    );
    const refused = await bench.deps.links.connect(byRefusal);
    expect(refused.kind).toBe("failure");
    await waitFor(() => bench.read(byRefusal).lifecycle?.adopted === true);

    const byReconcile = await bench.addWorkspace({
      state: "error",
      agentStartMark: "started",
    });
    const names = workspaceNames(byReconcile);
    bench.engine.setContainer(names.main, { running: true });
    await setBenchOwner(bench, byReconcile, OTHER_OWNER);
    await lifecycle.reconcile(bench.hostId, [mainContainer(byReconcile, true)]);
    await lifecycle.settled();
    await waitFor(() => bench.read(byReconcile).lifecycle?.adopted === true);

    for (const workspaceId of [byEvent, byRefusal, byReconcile]) {
      const matching = raised.filter((event) => event.key === `ownership:${workspaceId}`);
      expect(matching).toHaveLength(1);
      expect(matching[0]?.error.what).toBe(
        `The controller ${OTHER_OWNER.controllerName} took over the workspace ${bench.read(workspaceId).name}.`,
      );
      expect(matching[0]?.error.code).toBe("not-owner");
      expect(matching[0]?.error.outcome).toBe("failure");
      expect(matching[0]?.error.cause).toBe("A person gave this command there.");
      expect(matching[0]?.error.next).toBe(
        "Take over the workspace again, or remove it from the list of your work.",
      );
    }

    removeListener();
    lifecycle.stop();
    await bench.stop();

    const reopened = await makeLifecycleBench({ directory });
    const reopenedLifecycle = connectLifecycle(reopened.deps);
    const reopenedRaised: string[] = [];
    reopened.deps.problems.onChange((event) => {
      if (event.kind === "raised") {
        reopenedRaised.push(event.problem.key);
      }
    });
    try {
      const containers = [byEvent, byRefusal, byReconcile].map((workspaceId) =>
        mainContainer(workspaceId, true),
      );
      await reopenedLifecycle.reconcile(reopened.hostId, containers);
      await reopenedLifecycle.settled();
      expect(reopenedRaised).toEqual([]);
    } finally {
      reopenedLifecycle.stop();
      await reopened.stop();
    }
  } finally {
    lifecycle.stop();
    await bench.stop().catch(() => undefined);
    await rm(directory, { recursive: true, force: true });
  }
});

test("STO-51: the earlier owner sends no command", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const workspaceId = await bench.addWorkspace({ state: "running" });
    const names = workspaceNames(workspaceId);
    bench.engine.setContainer(names.main, { running: true });
    const connected = await bench.deps.links.connect(workspaceId);
    expect(connected.kind).toBe("success");
    const before = bench.engine.calls().length;

    await bench.supervisor(workspaceId).send({
      event: "ownership",
      data: { owner: OTHER_OWNER },
    });
    await waitFor(() => bench.read(workspaceId).lifecycle?.adopted === true);

    const stopped = await stopWorkspace(bench.deps, workspaceId);
    expect(stopped.kind).toBe("failure");
    if (stopped.kind === "failure") {
      expect(stopped.reason).toBe("adopted");
    }
    const calls = bench.engine.calls().slice(before);
    expect(calls.every((call) => READ_COMMANDS.has(call[0] ?? ""))).toBe(true);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});
