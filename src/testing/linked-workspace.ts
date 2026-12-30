import type { HostEngine, ProgramResult } from "../controller/containers/host-engine";
import { writeOwnership } from "../controller/store/ownership-record";
import type { WorkspaceLink } from "../controller/transport/workspace-link";
import { assertNever } from "../shared/bug";
import { systemIdSource } from "../shared/id-source";
import type { E2eTarget } from "./e2e-target";
import { startTestWorkspace } from "./workspace-target";

export type LinkedWorkspace = {
  workspaceId: string;
  main: string;
  engine: HostEngine;
  link: WorkspaceLink;
  exec(argv: string[]): Promise<ProgramResult>;
  cleanup(): Promise<void>;
};

const CONTROLLER_NAME = "linked workspace test";

export async function makeLinkedWorkspace(target: E2eTarget): Promise<LinkedWorkspace> {
  const controllerId = systemIdSource.randomId(32);
  const started = await startTestWorkspace(target, undefined, undefined, {
    controllerId,
    beforeStart: async (workspace) => {
      const written = await writeOwnership(
        {
          engine: workspace.engine,
          ids: systemIdSource,
          helperImage: workspace.images.helper,
          workspaceId: workspace.workspaceId,
          projectId: workspace.projectId,
        },
        {
          controllerId,
          controllerName: CONTROLLER_NAME,
          changedAt: target.engine.clock.now(),
        },
        "absent",
      );
      switch (written.kind) {
        case "success":
          break;
        case "failure":
        case "unknown":
          throw new Error(written.message);
        default:
          return assertNever(written);
      }
    },
  });
  switch (started.result.kind) {
    case "success":
      break;
    case "failure":
    case "unknown": {
      const message = started.result.message;
      await started.workspace.cleanup();
      throw new Error(message);
    }
    default:
      return assertNever(started.result);
  }
  const workspace = started.workspace;
  return {
    workspaceId: workspace.id,
    main: workspace.name,
    engine: workspace.engine,
    link: started.link,
    exec: (argv: string[]): Promise<ProgramResult> => workspace.exec(argv),
    cleanup: (): Promise<void> => workspace.cleanup(),
  };
}
