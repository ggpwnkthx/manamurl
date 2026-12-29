import { makeError } from "../../shared/errors/error-message";
import type { IdSource } from "../../shared/id-source";
import type { HostRecord } from "../../shared/records/hosts";
import type { Problems } from "../diagnostics/problems";
import { newRequestId } from "../diagnostics/request-errors";
import type { HostStatus } from "./host-state";

export function noticeStatusChange(
  context: { problems: Problems; ids: IdSource },
  host: HostRecord,
  before: HostStatus,
  after: HostStatus,
  runningWorkspaces: number,
): void {
  const key = `host-offline:${host.id}`;
  if (before.state === "online" && after.state === "offline" && runningWorkspaces > 0) {
    context.problems.raise(
      key,
      makeError({
        code: "host-no-answer",
        outcome: "failure",
        what: `The host "${host.name}" is offline. ${runningWorkspaces} workspaces were running on it.`,
        cause: after.cause === undefined ? { known: false } : { known: true, text: after.cause },
        next: "Make sure that the host is on and has a network connection. Manamurl checks the host again every 45 seconds.",
        request: newRequestId(context.ids),
      }),
    );
    return;
  }
  if (after.state === "online") {
    context.problems.end(key);
  }
}
