import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Controller } from "../controller/components/start-controller";
import { startController } from "../controller/components/start-controller";
import type { HostService } from "../controller/hosts/host-service";
import type { HostStatus } from "../controller/hosts/host-state";
import type { EnginePrograms } from "../controller/hosts/select-engine";
import type { StoreFaults } from "../controller/store/faults";
import type { ByteProcess } from "../controller/transport/host-command";
import { openHostStream } from "../controller/transport/host-command";
import { assertNever } from "../shared/bug";
import type { Clock } from "../shared/clock";
import { type IdSource, systemIdSource } from "../shared/id-source";
import { notKnown } from "../shared/known";
import type { HelloAnswer } from "../shared/link/schemas";
import { failure, type Outcome, success } from "../shared/outcome";
import { newShortId } from "../shared/records/identifiers";
import {
  type ProjectRecord,
  projectKind,
  type WorkspaceRecord,
  workspaceKind,
} from "../shared/records/projects";
import { realEnvironment } from "./isolation";
import type { LifecycleBench } from "./lifecycle-bench";
import { SequenceIdSource, TestClock } from "./test-clock";
import type { TestSupervisor } from "./test-supervisor";

export type TestController = {
  controller: Controller;
  home: string;
  seed(): Promise<{ projectId: string; workspaceId: string }>;
  connect(workspaceId: string, supervisor: TestSupervisor): Promise<Outcome<HelloAnswer>>;
  stop(): Promise<void>;
};

const BASE_COMMIT = "0000000000000000000000000000000000000000";

export async function startTestController(options?: {
  home?: string;
  env?: Record<string, string>;
  clock?: Clock;
  ids?: IdSource;
  programs?: EnginePrograms;
  faults?: StoreFaults;
}): Promise<TestController> {
  const temporary = options?.home === undefined;
  const home = options?.home ?? (await mkdtemp(join(tmpdir(), "manamurl-test-controller-")));
  const clock = options?.clock ?? new TestClock(1700000000000);
  const ids = options?.ids ?? new SequenceIdSource();
  const supervisors = new Map<string, TestSupervisor>();

  const openLink = (workspaceId: string): Outcome<ByteProcess> => {
    const supervisor = supervisors.get(workspaceId);
    if (supervisor === undefined) {
      return failure("no_test_supervisor", "There is no test supervisor for this workspace.");
    }
    return success(openHostStream({ kind: "local", env: { ...realEnvironment } }, supervisor.argv));
  };

  const started = await startController({
    env: { ...process.env, ...(options?.env ?? {}), MANAMURL_HOME: home },
    clock,
    ids,
    ...(options?.programs === undefined ? {} : { programs: options.programs }),
    ...(options?.faults === undefined ? {} : { faults: options.faults }),
    openLink,
  });
  if (started.kind !== "success") {
    if (temporary) {
      await rm(home, { recursive: true, force: true });
    }
    throw new Error(started.message);
  }
  const controller = started.value;

  return {
    controller,
    home,
    async seed(): Promise<{ projectId: string; workspaceId: string }> {
      // SequenceIdSource gives the same bytes each time, thus the two objects would have one identifier.
      const projectId = newShortId(systemIdSource);
      const workspaceId = newShortId(systemIdSource);
      const project: ProjectRecord = {
        id: projectId,
        name: "demo",
        source: "/demo",
        settings: {},
        approvedAddresses: [],
      };
      const workspace: WorkspaceRecord = {
        id: workspaceId,
        name: "red",
        projectId,
        hostId: "local",
        state: "stopped",
        role: "independent",
        agentStartMark: "started",
        branch: "main",
        baseCommit: BASE_COMMIT,
        startSettings: {},
        archived: false,
        pinned: false,
        lifecycle: {
          taskPrompt: "",
          attempt: 1,
          adopted: false,
          promptTyped: false,
          stateAt: controller.clock.now(),
        },
      };
      const written = await controller.store.transact<string>((tx) => {
        tx.put(projectKind, project);
        tx.put(workspaceKind, workspace);
        return success(true);
      });
      switch (written.kind) {
        case "success":
          break;
        case "failure":
        case "unknown":
          throw new Error(written.message);
        default:
          return assertNever(written);
      }
      return { projectId, workspaceId };
    },
    async connect(workspaceId: string, supervisor: TestSupervisor): Promise<Outcome<HelloAnswer>> {
      supervisors.set(workspaceId, supervisor);
      return await controller.lifecycle.links.connect(workspaceId);
    },
    async stop(): Promise<void> {
      await controller.stop();
      if (temporary) {
        await rm(home, { recursive: true, force: true });
      }
    },
  };
}

export async function benchController(
  bench: LifecycleBench,
): Promise<{ controller: Controller; stop(): Promise<void> }> {
  const started = await startTestController({ clock: bench.clock });
  const base = started.controller;
  const deps = bench.deps;
  const hosts: HostService = {
    ...base.hosts,
    status(hostId: string): HostStatus {
      const host = deps.hostOf(hostId);
      switch (host.kind) {
        case "success":
          return host.value.status();
        case "failure":
        case "unknown":
          return { state: "offline", cause: host.message, containers: notKnown(host.message) };
        default:
          return assertNever(host);
      }
    },
  };
  const controller: Controller = {
    ...base,
    store: deps.store,
    clock: deps.clock,
    ids: deps.ids,
    logger: deps.logger,
    problems: deps.problems,
    lifecycle: deps,
    hosts,
  };
  return {
    controller,
    async stop(): Promise<void> {
      await started.stop();
    },
  };
}
