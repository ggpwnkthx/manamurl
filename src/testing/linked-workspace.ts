import type { HostEngine, ProgramResult } from "../controller/containers/host-engine";
import type { WorkspaceLink } from "../controller/transport/workspace-link";
import { assertNever } from "../shared/bug";
import type { E2eTarget } from "./e2e-target";
import { startTestWorkspace } from "./workspace-target";

export type LinkedWorkspace = {
  workspaceId: string;
  main: string;
  controllerId: string;
  engine: HostEngine;
  link: WorkspaceLink;
  exec(argv: string[]): Promise<ProgramResult>;
  cleanup(): Promise<void>;
};

export async function makeLinkedWorkspace(
  target: E2eTarget,
  options?: { nestedEngine?: boolean },
): Promise<LinkedWorkspace> {
  const started = await startTestWorkspace(target, options);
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
    controllerId: workspace.controllerId,
    engine: workspace.engine,
    link: started.link,
    exec: (argv: string[]): Promise<ProgramResult> => workspace.exec(argv),
    cleanup: (): Promise<void> => workspace.cleanup(),
  };
}
