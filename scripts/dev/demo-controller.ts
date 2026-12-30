import { type Controller, startController } from "../../src/controller/components/start-controller";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import { type EnginePrograms, enginePrograms } from "../../src/controller/hosts/select-engine";
import type { AgentCommands } from "../../src/controller/lifecycle/agent-start";
import { type LifecycleDeps, startWorkspace } from "../../src/controller/lifecycle/start";
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { workspaceKind } from "../../src/shared/records/projects";

const HOST_ONLINE_LIMIT_MS = 30000;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, () => resolve());
  });
}

function programsOf(engine: EngineAccess): EnginePrograms {
  return {
    podman: engine.kind === "podman" ? engine : { ...engine, kind: "podman", program: "podman" },
    docker: engine.kind === "docker" ? engine : { ...engine, kind: "docker", program: "docker" },
  };
}

export async function openDemoController(options: {
  home: string;
  agent: AgentCommands;
  engine?: EngineAccess;
}): Promise<Controller & { lifecycle: LifecycleDeps }> {
  const started = await startController({
    env: { ...process.env, MANAMURL_HOME: options.home },
    clock: systemClock,
    ids: systemIdSource,
    programs:
      options.engine === undefined
        ? enginePrograms({ kind: "local" }, systemClock)
        : programsOf(options.engine),
    agent: options.agent,
  });
  if (started.kind !== "success") {
    throw new Error(started.message);
  }
  const controller = started.value;
  const deadline = systemClock.now() + HOST_ONLINE_LIMIT_MS;
  while (controller.hosts.status(LOCAL_HOST_ID).state !== "online") {
    if (systemClock.now() > deadline) {
      await controller.stop();
      throw new Error(`The local host did not become online in ${HOST_ONLINE_LIMIT_MS} ms.`);
    }
    await wait(20);
  }
  return controller;
}

const demoAgent: AgentCommands = {
  first: (text) => ["/home/agent/test-agent.sh", text],
  resume: () => ["/home/agent/test-agent.sh", "--continue"],
  env: {},
  promptRoute: "argument",
};

async function main(): Promise<void> {
  const [home, command, workspaceId] = process.argv.slice(2);
  if (
    home === undefined ||
    (command !== "start" && command !== "stop") ||
    workspaceId === undefined
  ) {
    process.stderr.write("usage: demo-controller.ts <home> start|stop <workspaceId>\n");
    process.exitCode = 1;
    return;
  }
  const id = workspaceId;
  const controller = await openDemoController({ home, agent: demoAgent });
  if (command === "start") {
    controller.lifecycle.steps = controller.lifecycle.steps.map((step) => ({
      ...step,
      run: async (context) => {
        process.stdout.write(`step ${step.name}\n`);
        return await step.run(context);
      },
    }));
  }
  let lastState: string | undefined;
  function printState(): void {
    const stored = controller.store.get(workspaceKind, [id]);
    if (!stored.found) {
      return;
    }
    const state = stored.item.state;
    if (state !== lastState) {
      lastState = state;
      process.stdout.write(`state ${state}\n`);
    }
  }
  printState();
  let finished = false;
  const poll = (): void => {
    printState();
    if (!finished) {
      setImmediate(poll);
    }
  };
  setImmediate(poll);
  const result =
    command === "start"
      ? await startWorkspace(controller.lifecycle, id, "other_start")
      : await stopWorkspace(controller.lifecycle, id);
  finished = true;
  printState();
  await controller.stop();
  if (result.kind !== "success") {
    process.stderr.write(`${result.kind}: ${result.message}\n`);
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  await main();
}
