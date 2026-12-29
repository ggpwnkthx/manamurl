import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { EngineRefusal } from "./classify";
import { changeEngine, type EngineAccess, type EngineCall } from "./engine";
import { type EngineObject, inspectObject, type ObjectData } from "./objects";

export type MakeObject = {
  object: EngineObject;
  args: readonly string[];
  isOurs: (data: ObjectData) => boolean;
} & Pick<EngineCall, "stdin" | "signal" | "timeLimitMs" | "onOutput">;

export type MadeObject = { data: ObjectData; made: boolean };

export async function ensureObject(
  engine: EngineAccess,
  make: MakeObject,
): Promise<Outcome<MadeObject, EngineRefusal | "not_ours">> {
  const first = await inspectObject(engine, make.object);
  switch (first.kind) {
    case "failure":
      return first;
    case "unknown":
      return first;
    case "success": {
      if (first.value.found) {
        if (make.isOurs(first.value.item)) {
          return success({ data: first.value.item, made: false });
        }
        return failure(
          "not_ours",
          `an object with the name ${make.object.name} belongs to a different program`,
        );
      }
      break;
    }
    default:
      return assertNever(first);
  }

  const changed = await changeEngine(engine, {
    args: make.args,
    ...(make.stdin === undefined ? {} : { stdin: make.stdin }),
    ...(make.signal === undefined ? {} : { signal: make.signal }),
    ...(make.timeLimitMs === undefined ? {} : { timeLimitMs: make.timeLimitMs }),
    ...(make.onOutput === undefined ? {} : { onOutput: make.onOutput }),
  });

  switch (changed.kind) {
    case "failure":
      return changed;
    case "unknown": {
      const read = await inspectObject(engine, make.object);
      switch (read.kind) {
        case "failure":
          return read;
        case "unknown":
          return read;
        case "success": {
          if (!read.value.found) {
            return changed;
          }
          if (make.isOurs(read.value.item)) {
            return success({ data: read.value.item, made: true });
          }
          return failure(
            "not_ours",
            `an object with the name ${make.object.name} belongs to a different program`,
          );
        }
        default:
          return assertNever(read);
      }
    }
    case "success": {
      const read = await inspectObject(engine, make.object);
      switch (read.kind) {
        case "failure":
          return read;
        case "unknown":
          return read;
        case "success": {
          if (!read.value.found) {
            return unknown(
              "bad_answer",
              `the engine does not show the new object ${make.object.name}`,
            );
          }
          if (make.isOurs(read.value.item)) {
            return success({ data: read.value.item, made: true });
          }
          return failure(
            "not_ours",
            `an object with the name ${make.object.name} belongs to a different program`,
          );
        }
        default:
          return assertNever(read);
      }
    }
    default:
      return assertNever(changed);
  }
}
