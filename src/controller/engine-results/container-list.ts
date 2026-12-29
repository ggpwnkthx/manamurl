import { z } from "zod";
import { assertNever } from "../../shared/bug";
import { CAUSE_TEXT, type Outcome, success, unknown } from "../../shared/outcome";
import type { CommandOutput } from "../transport/host-command";
import { type EngineAccess, parseJsonOutput, readEngine } from "./engine";
import { inspectObject, type ObjectData } from "./objects";

export type ContainerData = ObjectData & {
  running: boolean;
  image: string;
  state: string;
  mounts: { volume?: string; target: string }[];
  addresses: string[];
};

const ID_PATTERN = /^[0-9a-f]{64}$/;
const INSPECT_SCHEMA = z.array(z.record(z.string(), z.unknown()));

type Field = { readonly present: boolean; readonly value: unknown };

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

function decodeExcerpt(output: CommandOutput): string {
  return new TextDecoder().decode(output.stdout).slice(0, 200);
}

function readIds(output: CommandOutput): Outcome<string[], never> {
  const text = new TextDecoder().decode(output.stdout);
  if (text.length === 0) {
    return success([]);
  }
  const lines = (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n");
  for (const line of lines) {
    if (!ID_PATTERN.test(line)) {
      return unknown("bad_answer", CAUSE_TEXT.bad_answer, line);
    }
  }
  return success(lines);
}

function readRecordId(record: Record<string, unknown>): string | undefined {
  const value = field(record, ["Id", "ID", "id"]);
  if (!value.present || typeof value.value !== "string" || value.value.length === 0) {
    return undefined;
  }
  return value.value;
}

function readName(record: Record<string, unknown>): string | undefined {
  const value = field(record, ["Name", "name"]);
  if (!value.present || typeof value.value !== "string") {
    return undefined;
  }
  const name = value.value.startsWith("/") ? value.value.slice(1) : value.value;
  return name.length > 0 ? name : undefined;
}

function readLabels(
  record: Record<string, unknown>,
): { readonly ok: true; readonly labels: Record<string, string> } | { readonly ok: false } {
  const config = field(record, ["Config"]);
  if (config.present && !isRecord(config.value)) {
    return { ok: false };
  }
  let labelsField: Field = { present: false, value: undefined };
  if (config.present && isRecord(config.value)) {
    labelsField = field(config.value, ["Labels"]);
  }
  if (!labelsField.present) {
    labelsField = field(record, ["Labels"]);
  }
  if (!labelsField.present || labelsField.value === null) {
    return { ok: true, labels: {} };
  }
  if (!isRecord(labelsField.value)) {
    return { ok: false };
  }
  const entries: [string, string][] = [];
  for (const [key, entry] of Object.entries(labelsField.value)) {
    if (typeof entry !== "string") {
      return { ok: false };
    }
    entries.push([key, entry]);
  }
  return { ok: true, labels: Object.fromEntries(entries) };
}

function readMounts(
  record: Record<string, unknown>,
):
  | { readonly ok: true; readonly mounts: { volume?: string; target: string }[] }
  | { readonly ok: false } {
  const value = field(record, ["Mounts"]);
  if (!value.present || value.value === null) {
    return { ok: true, mounts: [] };
  }
  if (!Array.isArray(value.value)) {
    return { ok: false };
  }
  const mounts: { volume?: string; target: string }[] = [];
  for (const entry of value.value) {
    if (!isRecord(entry)) {
      return { ok: false };
    }
    const destination = field(entry, ["Destination"]);
    if (!destination.present || typeof destination.value !== "string") {
      return { ok: false };
    }
    const type = field(entry, ["Type"]);
    if (type.present && type.value === "volume") {
      const name = field(entry, ["Name"]);
      if (!name.present || typeof name.value !== "string") {
        return { ok: false };
      }
      mounts.push({ volume: name.value, target: destination.value });
    } else {
      mounts.push({ target: destination.value });
    }
  }
  return { ok: true, mounts };
}

function readAddresses(
  record: Record<string, unknown>,
): { readonly ok: true; readonly addresses: string[] } | { readonly ok: false } {
  const settings = field(record, ["NetworkSettings"]);
  if (!settings.present || settings.value === null) {
    return { ok: true, addresses: [] };
  }
  if (!isRecord(settings.value)) {
    return { ok: false };
  }
  const networks = field(settings.value, ["Networks"]);
  if (!networks.present || networks.value === null) {
    return { ok: true, addresses: [] };
  }
  if (!isRecord(networks.value)) {
    return { ok: false };
  }
  const addresses: string[] = [];
  for (const entry of Object.values(networks.value)) {
    if (!isRecord(entry)) {
      return { ok: false };
    }
    const address = field(entry, ["IPAddress"]);
    if (address.present) {
      if (typeof address.value !== "string") {
        return { ok: false };
      }
      if (address.value.length > 0) {
        addresses.push(address.value);
      }
    }
  }
  return { ok: true, addresses };
}

function extractContainer(
  item: Record<string, unknown>,
  expectedId: string,
  excerpt: string,
): Outcome<ContainerData, never> {
  const id = readRecordId(item);
  if (id === undefined || id !== expectedId) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, `no data for ${expectedId}`);
  }
  const name = readName(item);
  if (name === undefined) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const labels = readLabels(item);
  if (!labels.ok) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const stateField = field(item, ["State"]);
  if (!stateField.present || !isRecord(stateField.value)) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const statusField = field(stateField.value, ["Status"]);
  if (
    !statusField.present ||
    typeof statusField.value !== "string" ||
    statusField.value.length === 0
  ) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const runningField = field(stateField.value, ["Running"]);
  if (!runningField.present || typeof runningField.value !== "boolean") {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const configField = field(item, ["Config"]);
  if (!configField.present || !isRecord(configField.value)) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const imageField = field(configField.value, ["Image"]);
  if (
    !imageField.present ||
    typeof imageField.value !== "string" ||
    imageField.value.length === 0
  ) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const mounts = readMounts(item);
  if (!mounts.ok) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const addresses = readAddresses(item);
  if (!addresses.ok) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  return success({
    id,
    name,
    labels: labels.labels,
    running: runningField.value,
    raw: item,
    image: imageField.value,
    state: statusField.value,
    mounts: mounts.mounts,
    addresses: addresses.addresses,
  });
}

function readEachObject(
  engine: EngineAccess,
  ids: readonly string[],
): Promise<Outcome<ContainerData[], never>> {
  return (async (): Promise<Outcome<ContainerData[], never>> => {
    const containers: ContainerData[] = [];
    for (const id of ids) {
      const result = await inspectObject(engine, { kind: "container", name: id });
      switch (result.kind) {
        case "failure":
          return unknown(
            "error_text_not_known",
            CAUSE_TEXT.error_text_not_known,
            result.externalText,
          );
        case "unknown":
          return unknown(result.cause, result.message, result.externalText);
        case "success": {
          if (!result.value.found) {
            continue;
          }
          const item = result.value.item.raw;
          if (!isRecord(item)) {
            return unknown("bad_answer", CAUSE_TEXT.bad_answer, `no data for ${id}`);
          }
          const extracted = extractContainer(item, id, JSON.stringify(item).slice(0, 200));
          switch (extracted.kind) {
            case "failure":
              return unknown(
                "error_text_not_known",
                CAUSE_TEXT.error_text_not_known,
                extracted.externalText,
              );
            case "unknown":
              return unknown(extracted.cause, extracted.message, extracted.externalText);
            case "success":
              containers.push(extracted.value);
              break;
            default:
              return assertNever(extracted);
          }
          break;
        }
        default:
          return assertNever(result);
      }
    }
    if (containers.length === 0) {
      const firstId = ids[0];
      return unknown(
        "bad_answer",
        CAUSE_TEXT.bad_answer,
        firstId === undefined ? undefined : `no data for ${firstId}`,
      );
    }
    return success(containers);
  })();
}

export async function listContainers(
  engine: EngineAccess,
): Promise<Outcome<ContainerData[], never>> {
  const listResult = await readEngine(engine, {
    args: [
      "ps",
      "--all",
      "--no-trunc",
      "--filter",
      "label=manamurl.managed=1",
      "--format",
      "{{.ID}}",
    ],
  });
  switch (listResult.kind) {
    case "failure":
      return unknown(
        "error_text_not_known",
        CAUSE_TEXT.error_text_not_known,
        listResult.externalText,
      );
    case "unknown":
      return unknown(listResult.cause, listResult.message, listResult.externalText);
    case "success": {
      if (!listResult.value.found) {
        return unknown("bad_answer", CAUSE_TEXT.bad_answer);
      }
      const output = listResult.value.item;
      const idsResult = readIds(output);
      switch (idsResult.kind) {
        case "unknown":
          return unknown(idsResult.cause, idsResult.message, idsResult.externalText);
        case "failure":
          return unknown(
            "error_text_not_known",
            CAUSE_TEXT.error_text_not_known,
            idsResult.externalText,
          );
        case "success": {
          const ids = idsResult.value;
          if (ids.length === 0) {
            return success([]);
          }
          const inspectResult = await readEngine(engine, {
            args: ["container", "inspect", ...ids],
          });
          switch (inspectResult.kind) {
            case "failure":
              return unknown(
                "error_text_not_known",
                CAUSE_TEXT.error_text_not_known,
                inspectResult.externalText,
              );
            case "unknown":
              return unknown(
                inspectResult.cause,
                inspectResult.message,
                inspectResult.externalText,
              );
            case "success": {
              if (!inspectResult.value.found) {
                return await readEachObject(engine, ids);
              }
              const inspectOutput = inspectResult.value.item;
              const parsed = parseJsonOutput(inspectOutput, INSPECT_SCHEMA);
              switch (parsed.kind) {
                case "failure":
                  return unknown(
                    "error_text_not_known",
                    CAUSE_TEXT.error_text_not_known,
                    parsed.externalText,
                  );
                case "unknown":
                  return unknown(parsed.cause, parsed.message, parsed.externalText);
                case "success": {
                  const excerpt = decodeExcerpt(inspectOutput);
                  const itemsById = new Map<string, Record<string, unknown>>();
                  for (const record of parsed.value) {
                    const recordId = readRecordId(record);
                    if (recordId !== undefined) {
                      itemsById.set(recordId, record);
                    }
                  }
                  const containers: ContainerData[] = [];
                  for (const id of ids) {
                    const item = itemsById.get(id);
                    if (item === undefined) {
                      return unknown("bad_answer", CAUSE_TEXT.bad_answer, `no data for ${id}`);
                    }
                    const extracted = extractContainer(item, id, excerpt);
                    switch (extracted.kind) {
                      case "failure":
                        return unknown(
                          "error_text_not_known",
                          CAUSE_TEXT.error_text_not_known,
                          extracted.externalText,
                        );
                      case "unknown":
                        return unknown(extracted.cause, extracted.message, extracted.externalText);
                      case "success":
                        containers.push(extracted.value);
                        break;
                      default:
                        return assertNever(extracted);
                    }
                  }
                  return success(containers);
                }
                default:
                  return assertNever(parsed);
              }
            }
            default:
              return assertNever(inspectResult);
          }
        }
        default:
          return assertNever(idsResult);
      }
    }
    default:
      return assertNever(listResult);
  }
}
