import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { workspaceKind } from "../../shared/records/projects";
import { makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { exampleWorkspace } from "../../testing/record-examples";
import { SequenceIdSource, TestClock } from "../../testing/test-clock";
import { CHECK_INTERVAL_MS } from "../hosts/check-loop";
import type { EnginePrograms } from "../hosts/select-engine";
import { type Controller, startController } from "./start-controller";

const PODMAN_INFO = JSON.stringify({
  version: { Version: "5.2.0" },
  host: {
    security: {
      rootless: true,
      seccompEnabled: true,
      apparmorEnabled: true,
      selinuxEnabled: true,
    },
    serviceIsRemote: false,
  },
  store: { volumePath: "/var/lib/containers/storage/volumes" },
});

const MARK_VOLUME = JSON.stringify([
  {
    Name: "manamurl-host",
    Labels: { "manamurl.managed": "1", "manamurl.host": "a".repeat(32) },
  },
]);

async function waitFor(condition: () => boolean): Promise<void> {
  const deadline = systemClock.now() + 10000;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error("Timed out waiting for condition");
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

async function nextCheckOffline(controller: Controller, clock: TestClock): Promise<void> {
  const before = controller.hosts.status("local");
  clock.advance(CHECK_INTERVAL_MS);
  await waitFor(() => {
    const status = controller.hosts.status("local");
    return status.state === "offline" && status !== before;
  });
}

async function presentProblemsFor(state: "running" | "stopped") {
  const home = await mkdtemp(join(tmpdir(), "manamurl-running-count-"));
  const clock = new TestClock(1000);
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  const rules = [
    { match: ["info"], answer: { stdout: PODMAN_INFO } },
    { match: ["volume", "inspect"], answer: { stdout: MARK_VOLUME } },
    { match: ["version"], answer: { stdout: JSON.stringify({ Version: "5.2.0" }) } },
    { match: ["ps"], answer: { stdout: "" } },
  ];
  podman.setRules(rules);
  docker.setRules(rules);
  const route = { kind: "local" as const };
  const programs: EnginePrograms = {
    podman: { kind: "podman", program: podman.program, route, clock },
    docker: { kind: "docker", program: docker.program, route, clock },
  };
  let controller: Controller | undefined;
  try {
    const started = await startController({
      env: { ...process.env, MANAMURL_HOME: home },
      clock,
      ids: new SequenceIdSource(),
      programs,
    });
    expect(started.kind).toBe("success");
    if (started.kind !== "success") {
      throw new Error(started.message);
    }
    controller = started.value;
    const running = controller;
    await waitFor(() => running.hosts.status("local").state === "online");
    const stored = await running.store.put(
      workspaceKind,
      exampleWorkspace({ hostId: "local", state }),
    );
    expect(stored.kind).toBe("success");

    podman.setRules([]);
    for (let count = 0; count < 4; count++) {
      await nextCheckOffline(running, clock);
    }
    return running.problems.present();
  } finally {
    if (controller !== undefined) {
      await controller.stop();
    }
    podman.remove();
    docker.remove();
    await rm(home, { recursive: true, force: true });
  }
}

test("HST-47: a host with a running workspace gives one message", async () => {
  const running = await presentProblemsFor("running");
  expect(running).toHaveLength(1);
  expect(running[0]?.key).toBe("host-offline:local");
  expect(running[0]?.error.cause.length).toBeGreaterThan(0);

  const stopped = await presentProblemsFor("stopped");
  expect(stopped).toEqual([]);
});
