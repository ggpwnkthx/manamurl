import { assertNever } from "../../shared/bug";
import {
  CAUSE_TEXT,
  type Found,
  failure,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import type { CommandOutput } from "../transport/host-command";
import type { EngineRefusal } from "./classify";
import { CHANGE_TIME_LIMIT_MS, changeEngine, type EngineAccess } from "./engine";
import { type EngineObject, inspectObject } from "./objects";

export type StopProof = { stopped: true; by: "answer" | "read" };

type StopResult = Outcome<Found<CommandOutput>, EngineRefusal>;

function stopText(stop: StopResult): string | undefined {
  switch (stop.kind) {
    case "failure":
    case "unknown":
      return stop.externalText;
    case "success":
      return stop.value.found ? stop.value.item.stderr : undefined;
    default:
      return assertNever(stop);
  }
}

export async function stopContainer(
  engine: EngineAccess,
  name: string,
  graceSeconds: number,
): Promise<Outcome<StopProof, EngineRefusal | "still_runs">> {
  const timeLimitMs = Math.max(CHANGE_TIME_LIMIT_MS, graceSeconds * 1000 + 60000);
  const stop = await changeEngine(engine, {
    args: ["stop", "--time", String(graceSeconds), name],
    timeLimitMs,
  });
  const read = await inspectObject(engine, { kind: "container", name });
  const by: StopProof["by"] = stop.kind === "success" ? "answer" : "read";
  switch (read.kind) {
    case "success": {
      if (!read.value.found) {
        return success({ stopped: true, by });
      }
      if (read.value.item.running === false) {
        return success({ stopped: true, by });
      }
      if (read.value.item.running === true) {
        return failure(
          "still_runs",
          `the container ${name} runs after the stop command`,
          stopText(stop),
        );
      }
      return unknown("bad_answer", CAUSE_TEXT.bad_answer, stopText(stop));
    }
    case "failure":
      return unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, stopText(stop));
    case "unknown":
      return unknown(read.cause, CAUSE_TEXT[read.cause], stopText(stop));
    default:
      return assertNever(read);
  }
}

function removalArgs(object: EngineObject): readonly string[] {
  switch (object.kind) {
    case "container":
      return ["rm", object.name];
    case "volume":
      return ["volume", "rm", object.name];
    case "network":
      return ["network", "rm", object.name];
    case "image":
      return ["rmi", object.name];
    default:
      return assertNever(object.kind);
  }
}

export async function removeObject(
  engine: EngineAccess,
  object: EngineObject,
): Promise<Outcome<true, EngineRefusal>> {
  const first = await changeEngine(engine, { args: removalArgs(object) });
  switch (first.kind) {
    case "success":
      return success(true);
    case "failure":
      return first;
    case "unknown": {
      const read = await inspectObject(engine, object);
      switch (read.kind) {
        case "success":
          if (!read.value.found) {
            return success(true);
          }
          return first;
        case "failure":
        case "unknown":
          return first;
        default:
          return assertNever(read);
      }
    }
    default:
      return assertNever(first);
  }
}

export type ObjectEnd = { object: EngineObject; result: Outcome<true, EngineRefusal> };

export async function removeObjects(
  engine: EngineAccess,
  objects: readonly EngineObject[],
): Promise<ObjectEnd[]> {
  const ends: ObjectEnd[] = [];
  for (const object of objects) {
    const result = await removeObject(engine, object);
    ends.push({ object, result });
  }
  return ends;
}

export function mayDeleteRecord(ends: readonly ObjectEnd[], hostLossConfirmed: boolean): boolean {
  if (hostLossConfirmed) {
    return true;
  }
  return ends.every((entry) => entry.result.kind === "success");
}
