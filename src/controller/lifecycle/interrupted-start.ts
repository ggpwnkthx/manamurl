import { workspaceKind } from "../../shared/records/projects";
import { continueStart, type LifecycleDeps } from "./start";

export async function continueInterruptedStarts(
  deps: LifecycleDeps,
  hostId: string,
): Promise<void> {
  const pending = deps.store.list(workspaceKind).filter((stored) => {
    const record = stored.value;
    return (
      record.hostId === hostId &&
      record.state === "creating" &&
      record.lifecycle?.adopted === false &&
      !deps.locks.busy(record.id).found
    );
  });
  await Promise.all(
    pending.map(async (stored) => {
      try {
        await continueStart(deps, stored.value.id);
      } catch (error) {
        const cause = error instanceof Error ? error.message : String(error);
        deps.logger.log({
          level: "error",
          event: "start.continue_failed",
          message: `The interrupted start of workspace ${stored.value.id} could not continue.`,
          workspace: stored.value.id,
          code: "internal-error",
          cause,
        });
      }
    }),
  );
}
