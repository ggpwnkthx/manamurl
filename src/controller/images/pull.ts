import { assertNever, Bug } from "../../shared/bug";
import { type Outcome, success, unknown } from "../../shared/outcome";
import type { EngineRefusal } from "../engine-results/classify";
import { changeEngine, type EngineAccess, type EngineCall } from "../engine-results/engine";
import { type EngineObject, inspectObject, type ObjectData } from "../engine-results/objects";

export const PULL_TIME_LIMIT_MS = 1800000; // IMG-26

const REFERENCE_PATTERN = /^[a-z0-9][A-Za-z0-9._:/-]*@sha256:[0-9a-f]{64}$/;

export async function pullImage(
  engine: EngineAccess,
  reference: string,
  call: { signal?: AbortSignal; onOutput?: EngineCall["onOutput"] },
): Promise<Outcome<ObjectData, EngineRefusal>> {
  if (!REFERENCE_PATTERN.test(reference)) {
    throw new Bug(`the image reference ${reference} is not valid`);
  }
  const object: EngineObject = { kind: "image", name: reference };
  const first = await inspectObject(engine, object);
  switch (first.kind) {
    case "failure":
      return first;
    case "unknown":
      return first;
    case "success":
      if (first.value.found) {
        return success(first.value.item);
      }
      break;
    default:
      return assertNever(first);
  }

  const pulled = await changeEngine(engine, {
    args: ["pull", reference],
    timeLimitMs: PULL_TIME_LIMIT_MS,
    ...(call.signal === undefined ? {} : { signal: call.signal }),
    ...(call.onOutput === undefined ? {} : { onOutput: call.onOutput }),
  });

  const second = await inspectObject(engine, object);
  switch (second.kind) {
    case "failure":
      return second;
    case "unknown":
      return second;
    case "success":
      if (second.value.found) {
        return success(second.value.item);
      }
      switch (pulled.kind) {
        case "failure":
          return pulled;
        case "unknown":
          return pulled;
        case "success":
          return unknown("bad_answer", "the engine does not have the image after the download");
        default:
          return assertNever(pulled);
      }
    default:
      return assertNever(second);
  }
}
