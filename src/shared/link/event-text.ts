import { failure, type Outcome, success } from "../outcome";
import { type OutsideSource, type OutsideText, outsideText } from "../outside-text";
import type { StateChanges } from "./state-event";

export type StatusEvent = {
  name: "agent" | "turn" | "terminals" | "ports" | "changes";
  removed: string[];
  set: Record<string, string | number | boolean | OutsideText>;
};

type StatusEventName = StatusEvent["name"];

const STATUS_EVENT_NAMES: readonly StatusEventName[] = [
  "agent",
  "turn",
  "terminals",
  "ports",
  "changes",
];
const UNKNOWN_NAME_TEXT = "The event has a name that is not known.";
const BAD_VALUE_TEXT = "The event has a value that is not correct.";
const FIXED_WORD = /^[a-z-]{1,40}$/;

function isStatusEventName(name: string): name is StatusEventName {
  return (STATUS_EVENT_NAMES as readonly string[]).includes(name);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fieldName(key: string): string {
  const dot = key.lastIndexOf(".");
  return dot === -1 ? key : key.slice(dot + 1);
}

function readScalar(
  set: StatusEvent["set"],
  key: string,
  value: unknown,
  source: OutsideSource,
): boolean {
  if (typeof value === "number" || typeof value === "boolean") {
    set[key] = value;
    return true;
  }
  if (typeof value === "string") {
    const field = fieldName(key);
    if (field === "state" || field === "kind") {
      if (!FIXED_WORD.test(value)) {
        return false;
      }
      set[key] = value;
      return true;
    }
    set[`${key}Text`] = outsideText(value, source);
    return true;
  }
  return false;
}

export function readStatusEvent(
  name: string,
  changes: StateChanges,
): Outcome<StatusEvent, "bad_event"> {
  if (!isStatusEventName(name)) {
    return failure("bad_event", UNKNOWN_NAME_TEXT);
  }
  const set: StatusEvent["set"] = {};
  let pathNumber = 0;
  for (const [key, value] of Object.entries(changes.set)) {
    if (name === "changes") {
      pathNumber += 1;
      const keyName = `pathText${pathNumber}`;
      set[keyName] = outsideText(key, "repository");
      if (isRecord(value)) {
        for (const [field, fieldValue] of Object.entries(value)) {
          if (fieldValue === null) {
            continue;
          }
          if (!readScalar(set, `${keyName}.${field}`, fieldValue, "repository")) {
            return failure("bad_event", BAD_VALUE_TEXT);
          }
        }
      }
      continue;
    }
    if (isRecord(value)) {
      for (const [field, fieldValue] of Object.entries(value)) {
        if (fieldValue === null) {
          continue;
        }
        if (!readScalar(set, `${key}.${field}`, fieldValue, "agent")) {
          return failure("bad_event", BAD_VALUE_TEXT);
        }
      }
      continue;
    }
    if (!readScalar(set, key, value, "agent")) {
      return failure("bad_event", BAD_VALUE_TEXT);
    }
  }
  return success({ name, removed: [...changes.removed], set });
}
