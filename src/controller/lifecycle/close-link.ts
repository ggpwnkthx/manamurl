import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import { keepSupervisorLog } from "../diagnostics/supervisor-log";
import { requestRead } from "../transport/workspace-link";
import type { LifecycleDeps } from "./start";

function answerText(value: unknown): Outcome<string> {
  if (
    typeof value === "object" &&
    value !== null &&
    "text" in value &&
    typeof value.text === "string"
  ) {
    return success(stripControlCharacters(outsideText(value.text, "service")));
  }
  return unknown("bad_answer", "The supervisor log answer has no text.");
}

export async function closeLink(deps: LifecycleDeps, workspaceId: string): Promise<void> {
  const link = deps.links.get(workspaceId);
  if (!link.found) {
    deps.links.close(workspaceId);
    return;
  }
  await keepSupervisorLog(
    {
      stateDirectory: deps.dirs.state,
      clock: deps.clock,
      logger: deps.logger,
      registry: deps.registry,
    },
    workspaceId,
    async () => {
      const result = await requestRead(link.item, "supervisor.log", {}, 1);
      switch (result.kind) {
        case "success":
          return answerText(result.value);
        case "failure":
          return failure(result.reason, result.message, result.externalText);
        case "unknown":
          return unknown(result.cause, result.message, result.externalText);
        default:
          return assertNever(result);
      }
    },
  );
  deps.links.close(workspaceId);
}
