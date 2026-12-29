import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { StoredCustomImage } from "../../shared/custom-image";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { EngineRefusal } from "../engine-results/classify";
import { changeEngine, type EngineAccess, type EngineCall } from "../engine-results/engine";
import { inspectObject, type ObjectData } from "../engine-results/objects";
import { PULL_TIME_LIMIT_MS, pullImage } from "./pull";

function repositoryOf(name: string): string {
  const slash = name.lastIndexOf("/");
  const colon = name.lastIndexOf(":");
  if (colon > slash) {
    return name.slice(0, colon);
  }
  return name;
}

function stringField(raw: unknown, key: string): string | undefined {
  if (typeof raw !== "object" || raw === null || !(key in raw)) {
    return undefined;
  }
  const record = raw as Record<string, unknown>;
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function repoDigestList(raw: unknown): string[] {
  if (typeof raw !== "object" || raw === null || !("RepoDigests" in raw)) {
    return [];
  }
  const record = raw as Record<string, unknown>;
  const value = record.RepoDigests;
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === "string");
}

function digestFor(item: ObjectData, repository: string): string | undefined {
  const rawDigest = stringField(item.raw, "Digest");
  const digests: string[] = [];
  for (const entry of repoDigestList(item.raw)) {
    const separator = entry.indexOf("@");
    if (separator === -1) {
      continue;
    }
    if (entry.slice(0, separator) !== repository) {
      continue;
    }
    const digest = entry.slice(separator + 1);
    if (digest.length > 0) {
      digests.push(digest);
    }
  }
  if (digests.length === 0) {
    return undefined;
  }
  const differing = digests.find((digest) => digest !== rawDigest);
  return differing ?? digests[0];
}

export async function requestCustomImage(
  engine: EngineAccess,
  name: string,
  clock: Clock,
  signal?: AbortSignal,
): Promise<Outcome<StoredCustomImage, EngineRefusal | "no_digest">> {
  const pulled = await changeEngine(engine, {
    args: ["pull", name],
    timeLimitMs: PULL_TIME_LIMIT_MS,
    ...(signal === undefined ? {} : { signal }),
  });
  switch (pulled.kind) {
    case "failure":
      return pulled;
    case "unknown":
      return pulled;
    case "success":
      if (!pulled.value.found) {
        return unknown("bad_answer", "the engine did not find the image");
      }
      break;
    default:
      return assertNever(pulled);
  }

  const inspected = await inspectObject(engine, { kind: "image", name });
  switch (inspected.kind) {
    case "failure":
      return inspected;
    case "unknown":
      return inspected;
    case "success": {
      if (!inspected.value.found) {
        return failure("no_digest", `The engine gave no digest for ${name}.`);
      }
      const digest = digestFor(inspected.value.item, repositoryOf(name));
      if (digest === undefined) {
        return failure("no_digest", `The engine gave no digest for ${name}.`);
      }
      return success({ name, digest, at: clock.now() });
    }
    default:
      return assertNever(inspected);
  }
}

export function customImageReference(image: StoredCustomImage): string {
  return `${repositoryOf(image.name)}@${image.digest}`;
}

export async function getCustomImage(
  engine: EngineAccess,
  image: StoredCustomImage,
  call: { signal?: AbortSignal; onOutput?: EngineCall["onOutput"] },
): Promise<Outcome<ObjectData, EngineRefusal>> {
  return await pullImage(engine, customImageReference(image), call);
}
