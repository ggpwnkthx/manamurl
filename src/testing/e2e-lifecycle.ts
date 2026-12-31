import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildContainerProgram } from "../../scripts/build";
import { type Controller, startController } from "../controller/components/start-controller";
import type { EngineKind } from "../controller/engine-results/classify";
import type { EngineAccess } from "../controller/engine-results/engine";
import { LOCAL_HOST_ID } from "../controller/hosts/host-records";
import { type HostServiceDeps, localAccess } from "../controller/hosts/host-service";
import type { EnginePrograms } from "../controller/hosts/select-engine";
import { createImageBuilder } from "../controller/images/image-builder";
import { productBuild } from "../controller/images/product-build";
import type { AgentCommands } from "../controller/lifecycle/agent-start";
import { type LifecycleParts, openLifecycle } from "../controller/lifecycle/open-lifecycle";
import type { LifecycleDeps } from "../controller/lifecycle/start";
import { stopWorkspace } from "../controller/lifecycle/stop";
import { Bug } from "../shared/bug";
import { systemClock } from "../shared/clock";
import { systemIdSource } from "../shared/id-source";
import { success } from "../shared/outcome";
import { workspaceKind } from "../shared/records/projects";
import type { E2eTarget } from "./e2e-target";

const HOST_ONLINE_LIMIT_MS = 60000;
const HOST_POLL_MS = 20;

export type E2eLifecycle = {
  deps: LifecycleDeps;
  parts: LifecycleParts;
  commands: string[][];
  addProject(source: string): Promise<string>;
  close(): Promise<void>;
};

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, () => resolve());
  });
}

async function waitForHostOnline(controller: Controller): Promise<void> {
  const deadline = systemClock.now() + HOST_ONLINE_LIMIT_MS;
  while (controller.hosts.status(LOCAL_HOST_ID).state !== "online") {
    if (systemClock.now() > deadline) {
      throw new Error(`The local host did not become online in ${HOST_ONLINE_LIMIT_MS} ms.`);
    }
    await wait(HOST_POLL_MS);
  }
}

function withEnvironment(
  route: EngineAccess["route"],
  environment: Record<string, string> | undefined,
): EngineAccess["route"] {
  if (environment === undefined) {
    return route;
  }
  return { ...route, env: { ...(route.env ?? {}), ...environment } };
}

function observedEngine(
  base: EngineAccess,
  kind: EngineKind,
  environment: Record<string, string> | undefined,
  commands: string[][],
): EngineAccess {
  return {
    ...base,
    kind,
    program: kind,
    route: withEnvironment(base.route, environment),
    observe: (argv, timeLimitMs) => {
      commands.push([...argv.slice(1)]);
      base.observe?.(argv, timeLimitMs);
    },
  };
}

export async function openE2eLifecycle(
  target: E2eTarget,
  options?: {
    change?(parts: LifecycleParts): Partial<LifecycleParts>;
    env?: Record<string, string>;
  },
): Promise<E2eLifecycle> {
  if (process.arch !== "x64" && process.arch !== "arm64") {
    throw new Bug(`the processor ${process.arch} has no container program`);
  }
  const built = await buildContainerProgram(process.arch);
  if (built !== 0) {
    throw new Error("the container program did not build");
  }

  const commands: string[][] = [];
  const environment = options?.env;
  const programs: EnginePrograms = {
    podman: observedEngine(target.engine, "podman", environment, commands),
    docker: observedEngine(target.engine, "docker", environment, commands),
  };
  const agent: AgentCommands = {
    first: () => ["bash"],
    resume: () => ["bash"],
    env: {},
    promptRoute: "terminal",
  };
  const started = await startController({
    env: {
      ...process.env,
      MANAMURL_HOME: target.home,
      XDG_RUNTIME_DIR: join(target.home, "run"),
    },
    clock: systemClock,
    ids: systemIdSource,
    programs,
    agent,
  });
  if (started.kind !== "success") {
    throw new Error(started.message);
  }
  const controller = started.value;

  try {
    await waitForHostOnline(controller);
    const baseAccess = localAccess(programs, systemClock, systemIdSource);
    const accessOf: HostServiceDeps["accessOf"] = (host) => {
      const result = baseAccess(host);
      if (result.kind !== "success") {
        return result;
      }
      const access = result.value;
      const withEnv = (engine: EngineAccess): EngineAccess =>
        environment === undefined
          ? engine
          : { ...engine, route: withEnvironment(engine.route, environment) };
      return success({
        ...access,
        route: withEnvironment(access.route, environment),
        programs: {
          podman: withEnv(access.programs.podman),
          docker: withEnv(access.programs.docker),
        },
      });
    };

    const baseParts: LifecycleParts = {
      clock: systemClock,
      ids: systemIdSource,
      hosts: controller.hosts,
      projects: controller.lifecycle.projects,
      refresher: controller.lifecycle.refresher,
      builder: createImageBuilder(),
      settings: () => controller.settings.state(),
      images: async (host) =>
        await productBuild(
          controller.settings.state().settings,
          [
            {
              path: "/opt/manamurl/bin/manamurl",
              mode: 0o755,
              contents: new Uint8Array(readFileSync("dist/manamurl-container")),
            },
          ],
          host.engine.facts.architecture,
        ),
      accessOf,
      agent,
    };
    const changed = options?.change?.(baseParts);
    const parts: LifecycleParts = changed === undefined ? baseParts : { ...baseParts, ...changed };
    // One controller has one set of locks; a second set would let its host check continue a long start.
    const deps = { ...openLifecycle(controller, parts), locks: controller.lifecycle.locks };

    let closed = false;
    const close = async (): Promise<void> => {
      if (closed) {
        return;
      }
      closed = true;
      for (const stored of controller.store.list(workspaceKind)) {
        const workspaceId = stored.value.id;
        const state = stored.value.state;
        if (state === "running" || state === "creating" || state === "stopping") {
          await stopWorkspace(deps, workspaceId);
        }
        deps.links.close(workspaceId);
      }
      await controller.stop();
    };

    const addProject = async (source: string): Promise<string> => {
      const added = await controller.projects.add({ kind: "person" }, { source });
      if (added.kind !== "success") {
        throw new Error(added.message);
      }
      return added.value.id;
    };

    return { deps, parts, commands, addProject, close };
  } catch (error) {
    await controller.stop();
    throw error;
  }
}
