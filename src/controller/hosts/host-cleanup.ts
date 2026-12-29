import { assertNever } from "../../shared/bug";
import type { HostObjectEnd } from "../../shared/host-removal-view";
import { type Outcome, success } from "../../shared/outcome";
import type { EngineRefusal } from "../engine-results/classify";
import { removeObject } from "../engine-results/end-object";
import { type EngineAccess, readEngine } from "../engine-results/engine";
import { inspectObject } from "../engine-results/objects";
import { listManamurlImages } from "../images/image-list";
import { selectOldImages } from "../images/prune";
import type { CommandOutput } from "../transport/host-command";

const REPO_VOLUME_PREFIX = "manamurl-repo-";

function decodeOutput(output: CommandOutput): string {
  return new TextDecoder().decode(output.stdout);
}

function nonEmptyLines(text: string): string[] {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length > 0 && !seen.has(line)) {
      seen.add(line);
      lines.push(line);
    }
  }
  return lines;
}

function causeText(result: { message: string; externalText?: string }): string {
  if (result.externalText === undefined || result.externalText.length === 0) {
    return result.message;
  }
  return `${result.message}: ${result.externalText}`;
}

function stays(object: string, kind: "image" | "volume", cause: string): HostObjectEnd {
  return { object, kind, result: "stays", cause };
}

function removed(object: string, kind: "image" | "volume"): HostObjectEnd {
  return { object, kind, result: "removed" };
}

async function listVolumeNames(engine: EngineAccess): Promise<Outcome<string[], EngineRefusal>> {
  const result = await readEngine(engine, {
    args: ["volume", "ls", "--quiet", "--filter", "label=manamurl.managed=1"],
  });
  switch (result.kind) {
    case "failure":
    case "unknown":
      return result;
    case "success": {
      if (!result.value.found) {
        return success([]);
      }
      return success(nonEmptyLines(decodeOutput(result.value.item)));
    }
    default:
      return assertNever(result);
  }
}

async function cleanVolumes(
  engine: EngineAccess,
  projectIds: ReadonlySet<string>,
): Promise<HostObjectEnd[]> {
  const entries: HostObjectEnd[] = [];
  const listed = await listVolumeNames(engine);
  switch (listed.kind) {
    case "failure":
    case "unknown":
      entries.push(stays("repository volumes", "volume", causeText(listed)));
      return entries;
    case "success": {
      for (const name of listed.value) {
        const inspected = await inspectObject(engine, { kind: "volume", name });
        switch (inspected.kind) {
          case "failure":
          case "unknown":
            entries.push(stays(name, "volume", causeText(inspected)));
            break;
          case "success": {
            if (!inspected.value.found) {
              break;
            }
            if (!name.startsWith(REPO_VOLUME_PREFIX)) {
              break;
            }
            const id = name.slice(REPO_VOLUME_PREFIX.length);
            if (id.length === 0) {
              break;
            }
            if (inspected.value.item.labels["manamurl.project"] !== id) {
              break;
            }
            if (!projectIds.has(id)) {
              break;
            }
            const result = await removeObject(engine, { kind: "volume", name });
            switch (result.kind) {
              case "success":
                entries.push(removed(name, "volume"));
                break;
              case "failure":
              case "unknown":
                entries.push(stays(name, "volume", causeText(result)));
                break;
              default:
                return assertNever(result);
            }
            break;
          }
          default:
            return assertNever(inspected);
        }
      }
      return entries;
    }
    default:
      return assertNever(listed);
  }
}

async function cleanImages(
  engine: EngineAccess,
  onlyImages: ReadonlySet<string> | undefined,
): Promise<HostObjectEnd[]> {
  const entries: HostObjectEnd[] = [];
  const listed = await listManamurlImages(engine);
  switch (listed.kind) {
    case "failure":
    case "unknown":
      entries.push(stays("images of Manamurl", "image", causeText(listed)));
      return entries;
    case "success": {
      const images =
        onlyImages === undefined
          ? listed.value
          : listed.value.filter((image) => image.names.some((name) => onlyImages.has(name)));
      for (const image of images) {
        if (image.usedBy.length > 0) {
          const name = image.names[0] ?? image.id;
          entries.push(stays(name, "image", "a container uses it"));
        }
      }
      const old = selectOldImages(images, {
        currentNames: new Set(),
        lastGood: new Map(),
        keptVersions: new Map(),
      });
      for (const image of old) {
        const name = image.names[0] ?? image.id;
        const result = await removeObject(engine, { kind: "image", name });
        switch (result.kind) {
          case "success":
            entries.push(removed(name, "image"));
            break;
          case "failure":
          case "unknown":
            entries.push(stays(name, "image", causeText(result)));
            break;
          default:
            return assertNever(result);
        }
      }
      return entries;
    }
    default:
      return assertNever(listed);
  }
}

export async function cleanHost(
  engine: EngineAccess,
  projectIds: ReadonlySet<string>,
  onlyImages?: ReadonlySet<string>,
): Promise<HostObjectEnd[]> {
  const volumes = await cleanVolumes(engine, projectIds);
  const images = await cleanImages(engine, onlyImages);
  return [...volumes, ...images];
}
