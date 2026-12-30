import { assertNever } from "../../shared/bug";
import { CAUSE_TEXT, failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostEngine } from "../containers/host-engine";
import { labelDifference } from "../containers/remove-object";
import { workspaceNames } from "../data-model/object-names";

const STOP_TIME_SECONDS = "10";
const STILL_RUNNING_TEXT = "The container still runs after stop.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function containerLabels(item: unknown): Record<string, string> | undefined {
  if (!isRecord(item)) {
    return undefined;
  }
  const config = item.Config;
  let rawLabels: unknown;
  if (isRecord(config) && Object.hasOwn(config, "Labels")) {
    rawLabels = config.Labels;
  } else if (Object.hasOwn(item, "Labels")) {
    rawLabels = item.Labels;
  } else {
    return {};
  }
  if (rawLabels === undefined || rawLabels === null) {
    return {};
  }
  if (!isRecord(rawLabels)) {
    return undefined;
  }
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawLabels)) {
    if (typeof value !== "string") {
      return undefined;
    }
    labels[key] = value;
  }
  return labels;
}

function containerRunning(item: unknown): boolean | undefined {
  if (!isRecord(item)) {
    return undefined;
  }
  const state = item.State;
  if (!isRecord(state)) {
    return undefined;
  }
  return typeof state.Running === "boolean" ? state.Running : undefined;
}

function listedNames(stdout: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const name = line.trim();
    if (name.length > 0 && !seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}

function uniqueNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const name of names) {
    if (!seen.has(name)) {
      seen.add(name);
      result.push(name);
    }
  }
  return result;
}

export async function stopContainers(
  engine: HostEngine,
  workspaceId: string,
): Promise<Outcome<{ allStopped: true }, "still_running">> {
  const names = workspaceNames(workspaceId);
  const listed = await engine.read([
    "ps",
    "--all",
    "--filter",
    `label=manamurl.workspace=${workspaceId}`,
    "--format",
    "{{.Names}}",
  ]);
  let otherNames: string[];
  switch (listed.kind) {
    case "failure":
      return unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, listed.externalText);
    case "unknown":
      return unknown(listed.cause, listed.message, listed.externalText);
    case "success":
      otherNames = listedNames(listed.value.stdout);
      break;
    default:
      return assertNever(listed);
  }

  const targets = uniqueNames([names.engine, names.main, names.gate, ...otherNames]);
  const present: string[] = [];
  for (const name of targets) {
    const inspected = await engine.inspect("container", name);
    switch (inspected.kind) {
      case "failure":
        return unknown(
          "error_text_not_known",
          CAUSE_TEXT.error_text_not_known,
          inspected.externalText,
        );
      case "unknown":
        return unknown(inspected.cause, inspected.message, inspected.externalText);
      case "success": {
        if (!inspected.value.found) {
          continue;
        }
        const labels = containerLabels(inspected.value.item);
        if (labels === undefined) {
          return unknown("bad_answer", `the inspect report of container ${name} has no Labels`);
        }
        const difference = labelDifference(name, labels, {
          "manamurl.workspace": workspaceId,
        });
        if (difference.found) {
          return failure("still_running", difference.item);
        }
        present.push(name);
        break;
      }
      default:
        return assertNever(inspected);
    }
  }

  for (const name of present) {
    const stopped = await engine.change(["stop", "--time", STOP_TIME_SECONDS, name]);
    const after = await engine.inspect("container", name);
    switch (after.kind) {
      case "failure":
        return unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, after.externalText);
      case "unknown":
        return unknown(after.cause, after.message, after.externalText);
      case "success": {
        if (!after.value.found) {
          break;
        }
        const running = containerRunning(after.value.item);
        if (running === false) {
          break;
        }
        if (running === true) {
          const text = stopped.kind === "success" ? STILL_RUNNING_TEXT : stopped.message;
          return failure("still_running", text);
        }
        return unknown(
          "bad_answer",
          `the inspect report of container ${name} has no State.Running`,
        );
      }
      default:
        return assertNever(after);
    }
  }
  return success({ allStopped: true });
}
