import { assertNever } from "../../shared/bug";
import type { ImageType } from "../../shared/image-type";
import { type Outcome, success } from "../../shared/outcome";
import type { PruneResult } from "../../shared/prune-view";
import type { EngineRefusal } from "../engine-results/classify";
import { removeObject } from "../engine-results/end-object";
import type { EngineAccess } from "../engine-results/engine";
import { listManamurlImages, type ManamurlImage } from "./image-list";

export type KeepRules = {
  currentNames: ReadonlySet<string>;
  lastGood: ReadonlyMap<string, string>;
  keptVersions: ReadonlyMap<string, readonly string[]>;
};

const TYPE_ORDER: readonly ImageType[] = ["workspace", "helper", "engine", "harness", "base"];

function typeRank(type: ImageType): number {
  return TYPE_ORDER.indexOf(type);
}

function isKept(
  image: ManamurlImage,
  keep: KeepRules,
  lastGoodNames: ReadonlySet<string>,
): boolean {
  if (image.usedBy.length > 0) {
    return true;
  }
  if (image.names.some((name) => keep.currentNames.has(name))) {
    return true;
  }
  if (image.names.some((name) => lastGoodNames.has(name))) {
    return true;
  }
  if (image.harness !== undefined && image.version !== undefined) {
    const versions = keep.keptVersions.get(image.harness);
    if (versions?.includes(image.version)) {
      return true;
    }
  }
  return false;
}

export function selectOldImages(
  images: readonly ManamurlImage[],
  keep: KeepRules,
): ManamurlImage[] {
  const lastGoodNames = new Set(keep.lastGood.values());
  const selected = images.filter((image) => !isKept(image, keep, lastGoodNames));
  return selected.sort((a, b) => typeRank(a.type) - typeRank(b.type));
}

function causeText(message: string, externalText: string | undefined): string {
  if (externalText === undefined || externalText.length === 0) {
    return message;
  }
  return `${message}: ${externalText}`;
}

export async function pruneImages(
  engine: EngineAccess,
  keep: KeepRules,
): Promise<Outcome<PruneResult, EngineRefusal>> {
  const listed = await listManamurlImages(engine);
  switch (listed.kind) {
    case "failure":
    case "unknown":
      return listed;
    case "success": {
      const removed: PruneResult["removed"] = [];
      const failed: PruneResult["failed"] = [];
      for (const image of selectOldImages(listed.value, keep)) {
        const name = image.names[0] ?? image.id;
        const result = await removeObject(engine, { kind: "image", name });
        switch (result.kind) {
          case "success":
            removed.push({ name, type: image.type });
            break;
          case "failure":
            failed.push({
              name,
              type: image.type,
              known: true,
              cause: causeText(result.message, result.externalText),
            });
            break;
          case "unknown":
            failed.push({
              name,
              type: image.type,
              known: false,
              cause: causeText(result.message, result.externalText),
            });
            break;
          default:
            return assertNever(result);
        }
      }
      return success({ removed, failed });
    }
    default:
      return assertNever(listed);
  }
}
