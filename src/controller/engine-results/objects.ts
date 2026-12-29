import { z } from "zod";
import { assertNever } from "../../shared/bug";
import {
  ABSENT,
  CAUSE_TEXT,
  type Found,
  found,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import type { EngineRefusal, ObjectKind } from "./classify";
import { type EngineAccess, parseJsonOutput, readEngine } from "./engine";

export type EngineObject = { kind: ObjectKind; name: string };

export type ObjectData = {
  id: string;
  name: string;
  labels: Readonly<Record<string, string>>;
  running?: boolean;
  raw: unknown;
};

const INSPECT_SCHEMA = z.array(z.record(z.string(), z.unknown())).length(1);

type Field = { readonly present: boolean; readonly value: unknown };

type LabelsResult =
  { readonly ok: true; readonly labels: Record<string, string> } | { readonly ok: false };

function field(record: Record<string, unknown>, keys: readonly string[]): Field {
  for (const key of keys) {
    if (Object.hasOwn(record, key) && record[key] !== undefined) {
      return { present: true, value: record[key] };
    }
  }
  return { present: false, value: undefined };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readName(item: Record<string, unknown>, object: EngineObject): string | undefined {
  const nameField = field(item, ["Name", "name"]);
  if (nameField.present) {
    if (typeof nameField.value !== "string") {
      return undefined;
    }
    const name = nameField.value.startsWith("/") ? nameField.value.slice(1) : nameField.value;
    if (name.length > 0) {
      return name;
    }
  }
  if (object.kind === "image") {
    return object.name;
  }
  return undefined;
}

function readId(item: Record<string, unknown>, kind: ObjectKind, name: string): string | undefined {
  if (kind === "volume") {
    return name;
  }
  const idField = field(item, ["Id", "ID", "id"]);
  if (!idField.present || typeof idField.value !== "string" || idField.value.length === 0) {
    return undefined;
  }
  return idField.value;
}

function parseLabels(value: unknown): LabelsResult {
  if (value === null || value === undefined) {
    return { ok: true, labels: {} };
  }
  if (!isRecord(value)) {
    return { ok: false };
  }
  const entries: [string, string][] = [];
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== "string") {
      return { ok: false };
    }
    entries.push([key, entry]);
  }
  return { ok: true, labels: Object.fromEntries(entries) };
}

function readLabels(item: Record<string, unknown>, kind: ObjectKind): LabelsResult {
  if (kind === "container" || kind === "image") {
    const configField = field(item, ["Config"]);
    if (configField.present) {
      if (!isRecord(configField.value)) {
        return { ok: false };
      }
      const configLabels = field(configField.value, ["Labels"]);
      if (configLabels.present) {
        return parseLabels(configLabels.value);
      }
    }
    const labelsField = field(item, ["Labels"]);
    if (labelsField.present) {
      return parseLabels(labelsField.value);
    }
    return { ok: true, labels: {} };
  }
  const upper = field(item, ["Labels"]);
  if (upper.present) {
    return parseLabels(upper.value);
  }
  const lower = field(item, ["labels"]);
  if (lower.present) {
    return parseLabels(lower.value);
  }
  return { ok: true, labels: {} };
}

function readRunning(
  item: Record<string, unknown>,
): { readonly ok: true; readonly running: boolean } | { readonly ok: false } {
  const stateField = field(item, ["State"]);
  if (!stateField.present || !isRecord(stateField.value)) {
    return { ok: false };
  }
  const runningField = field(stateField.value, ["Running"]);
  if (!runningField.present || typeof runningField.value !== "boolean") {
    return { ok: false };
  }
  return { ok: true, running: runningField.value };
}

function extractObject(
  object: EngineObject,
  item: Record<string, unknown>,
  excerpt: string,
): Outcome<ObjectData, never> {
  const name = readName(item, object);
  if (name === undefined) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const id = readId(item, object.kind, name);
  if (id === undefined) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const labels = readLabels(item, object.kind);
  if (!labels.ok) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  if (object.kind === "container") {
    const running = readRunning(item);
    if (!running.ok) {
      return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
    }
    return success({
      id,
      name,
      labels: labels.labels,
      running: running.running,
      raw: item,
    });
  }
  return success({
    id,
    name,
    labels: labels.labels,
    raw: item,
  });
}

export async function inspectObject(
  engine: EngineAccess,
  object: EngineObject,
): Promise<Outcome<Found<ObjectData>, EngineRefusal>> {
  const result = await readEngine(engine, {
    args: [object.kind, "inspect", object.name],
  });
  switch (result.kind) {
    case "failure":
      return result;
    case "unknown":
      return result;
    case "success": {
      if (!result.value.found) {
        return success(ABSENT);
      }
      const output = result.value.item;
      const parsed = parseJsonOutput(output, INSPECT_SCHEMA);
      switch (parsed.kind) {
        case "failure":
          return parsed;
        case "unknown":
          return parsed;
        case "success": {
          const item = parsed.value[0];
          if (item === undefined) {
            const excerpt = new TextDecoder().decode(output.stdout).slice(0, 200);
            return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
          }
          const excerpt = new TextDecoder().decode(output.stdout).slice(0, 200);
          const extracted = extractObject(object, item, excerpt);
          switch (extracted.kind) {
            case "success":
              return success(found(extracted.value));
            case "unknown":
              return extracted;
            case "failure":
              return extracted;
            default:
              return assertNever(extracted);
          }
        }
        default:
          return assertNever(parsed);
      }
    }
    default:
      return assertNever(result);
  }
}
