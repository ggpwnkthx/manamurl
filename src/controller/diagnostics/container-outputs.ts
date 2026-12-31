import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { OutsideText } from "../../shared/outside-text";
import { workspaceKind } from "../../shared/records/projects";
import type { HostEngine } from "../containers/host-engine";
import type { LifecycleDeps } from "../lifecycle/start";
import { containerOutput } from "./request-errors";

type Output = { known: true; text: OutsideText } | { known: false; cause: string };

async function readOutput(engine: HostEngine, container: string): Promise<Output> {
  return await containerOutput(async () => {
    const result = await engine.read(["logs", "--tail", "40", container]);
    switch (result.kind) {
      case "success":
        return success(result.value.stdout + result.value.stderr);
      case "failure":
        return failure(result.reason, result.message, result.externalText);
      case "unknown":
        return unknown(result.cause, result.message, result.externalText);
      default:
        return assertNever(result);
    }
  });
}

export async function workspaceOutputs(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<{ container: string; output: Output }[], string>> {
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
  const engine = hostResult.value.engine;
  const listed = await engine.read([
    "ps",
    "--all",
    "--filter",
    `label=manamurl.workspace=${workspaceId}`,
    "--format",
    "{{.Names}}",
  ]);
  let names: string[];
  switch (listed.kind) {
    case "success":
      names = listed.value.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line !== "");
      break;
    case "failure":
      return failure(listed.reason, listed.message, listed.externalText);
    case "unknown":
      return unknown(listed.cause, listed.message, listed.externalText);
    default:
      return assertNever(listed);
  }
  const entries = await Promise.all(
    names.map(async (container) => ({
      container,
      output: await readOutput(engine, container),
    })),
  );
  return success(entries);
}
