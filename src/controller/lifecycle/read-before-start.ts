import { assertNever, Bug } from "../../shared/bug";
import { type HelloAnswer, terminalDetailsSchema } from "../../shared/link/schemas";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { MainEnd } from "../../shared/records/lifecycle-data";
import { workspaceKind } from "../../shared/records/projects";
import type { HostEngine } from "../containers/host-engine";
import { removeWorkspaceContainers } from "../containers/workspace-objects";
import { workspaceNames } from "../data-model/object-names";
import type { LifecycleDeps } from "./start";

export const AGENT_TERMINAL = "agent";

const BAD_REPORT_TEXT = "The inspect report of the main container is not correct.";
const NO_ANSWER_TEXT = "The supervisor did not answer.";
const BAD_TERMINALS_TEXT = "The hello answer of the supervisor has no list of terminals.";

export type BeforeStart =
  | { main: "absent" | "stopped" }
  | { main: "running"; agent: "running" | "none"; hello: HelloAnswer };

export async function readMain(
  engine: HostEngine,
  workspaceId: string,
): Promise<Outcome<{ state: "running" | "stopped" | "absent"; end?: MainEnd }>> {
  const names = workspaceNames(workspaceId);
  const inspected = await engine.inspect("container", names.main);
  switch (inspected.kind) {
    case "failure":
      return unknown("no_answer", NO_ANSWER_TEXT);
    case "unknown":
      return inspected;
    case "success": {
      if (!inspected.value.found) {
        return success({ state: "absent" });
      }
      const report = inspected.value.item;
      if (typeof report !== "object" || report === null || Array.isArray(report)) {
        return unknown("bad_answer", BAD_REPORT_TEXT);
      }
      const state = (report as Record<string, unknown>).State;
      if (typeof state !== "object" || state === null || Array.isArray(state)) {
        return unknown("bad_answer", BAD_REPORT_TEXT);
      }
      const fields = state as Record<string, unknown>;
      if (typeof fields.Running !== "boolean") {
        return unknown("bad_answer", BAD_REPORT_TEXT);
      }
      let exitCode: number | null;
      if (fields.ExitCode === undefined) {
        exitCode = null;
      } else if (typeof fields.ExitCode === "number" && Number.isInteger(fields.ExitCode)) {
        exitCode = fields.ExitCode;
      } else {
        return unknown("bad_answer", BAD_REPORT_TEXT);
      }
      if (typeof fields.OOMKilled !== "boolean") {
        return unknown("bad_answer", BAD_REPORT_TEXT);
      }
      let endedAt = 0;
      const finishedAt = fields.FinishedAt;
      if (finishedAt !== undefined && finishedAt !== "") {
        if (typeof finishedAt !== "string") {
          return unknown("bad_answer", BAD_REPORT_TEXT);
        }
        const parsed = Date.parse(finishedAt);
        if (Number.isNaN(parsed)) {
          return unknown("bad_answer", BAD_REPORT_TEXT);
        }
        endedAt = parsed > 0 ? parsed : 0;
      }
      return success({
        state: fields.Running ? "running" : "stopped",
        end: { exitCode, outOfMemory: fields.OOMKilled, endedAt },
      });
    }
    default:
      return assertNever(inspected);
  }
}

export async function readBeforeStart(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<BeforeStart>> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${workspaceId}.`);
  }
  const hostResult = deps.hostOf(stored.item.hostId);
  switch (hostResult.kind) {
    case "failure":
      return failure(hostResult.reason, hostResult.message, hostResult.externalText);
    case "unknown":
      return unknown(hostResult.cause, hostResult.message, hostResult.externalText);
    case "success":
      break;
    default:
      return assertNever(hostResult);
  }
  const main = await readMain(hostResult.value.engine, workspaceId);
  switch (main.kind) {
    case "failure":
      return unknown("no_answer", NO_ANSWER_TEXT);
    case "unknown":
      return main;
    case "success": {
      if (main.value.state !== "running") {
        return success({ main: main.value.state });
      }
      const connected = await deps.links.connect(workspaceId);
      switch (connected.kind) {
        case "failure":
          return unknown("no_answer", NO_ANSWER_TEXT);
        case "unknown":
          return connected;
        case "success": {
          const terminals = connected.value.terminals;
          if (!Array.isArray(terminals)) {
            return unknown("bad_answer", BAD_TERMINALS_TEXT);
          }
          let agentRunning = false;
          for (const entry of terminals) {
            const parsed = terminalDetailsSchema.safeParse(entry);
            if (!parsed.success) {
              return unknown("bad_answer", BAD_TERMINALS_TEXT);
            }
            if (parsed.data.terminal === AGENT_TERMINAL && parsed.data.state === "running") {
              agentRunning = true;
            }
          }
          return success({
            main: "running",
            agent: agentRunning ? "running" : "none",
            hello: connected.value,
          });
        }
        default:
          return assertNever(connected);
      }
    }
    default:
      return assertNever(main);
  }
}

export async function replaceContainers(
  engine: HostEngine,
  workspaceId: string,
  why: { reason: "start"; before: BeforeStart } | { reason: "stop" | "restart" | "removal" },
): Promise<Outcome<true, string>> {
  if (why.reason === "start" && why.before.main === "running" && why.before.agent === "running") {
    throw new Bug(
      `The start of workspace ${workspaceId} must not replace containers while its agent runs.`,
    );
  }
  const removed = await removeWorkspaceContainers(engine, workspaceId);
  switch (removed.kind) {
    case "success":
      return success(true);
    case "failure":
      return failure(removed.reason, removed.message, removed.externalText);
    case "unknown":
      return removed;
    default:
      return assertNever(removed);
  }
}
