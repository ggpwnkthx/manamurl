import { assertNever } from "../../shared/bug";
import type { ImageType } from "../../shared/image-type";
import { CAUSE_TEXT, type Outcome, success, unknown } from "../../shared/outcome";
import type { EngineRefusal } from "../engine-results/classify";
import type { EngineAccess } from "../engine-results/engine";
import { readEngine } from "../engine-results/engine";
import { inspectObject } from "../engine-results/objects";
import type { CommandOutput } from "../transport/host-command";
import { isManamurlImageName } from "./image-name";

export type ManamurlImage = {
  id: string;
  names: string[];
  type: ImageType;
  harness?: string;
  version?: string;
  usedBy: string[];
};

function errorFromRead(
  result: Extract<Outcome<unknown, EngineRefusal>, { kind: "failure" | "unknown" }>,
): Outcome<never, never> {
  switch (result.kind) {
    case "failure":
      return unknown("error_text_not_known", result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

function decodeOutput(output: CommandOutput): string {
  return new TextDecoder().decode(output.stdout);
}

function nonEmptyLines(text: string): string[] {
  const lines: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length > 0) {
      lines.push(line);
    }
  }
  return lines;
}

function uniqueLines(text: string): string[] {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const line of nonEmptyLines(text)) {
    if (!seen.has(line)) {
      seen.add(line);
      lines.push(line);
    }
  }
  return lines;
}

function isImageType(text: string | undefined): text is ImageType {
  return (
    text === "base" ||
    text === "harness" ||
    text === "workspace" ||
    text === "helper" ||
    text === "engine"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readRepoTags(raw: unknown): Outcome<string[], never> {
  if (!isRecord(raw)) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer);
  }
  const tags = raw.RepoTags;
  if (tags === null || tags === undefined) {
    return success([]);
  }
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === "string")) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer);
  }
  return success([...tags]);
}

function normalizeId(id: string): string {
  return id.startsWith("sha256:") ? id.slice("sha256:".length) : id;
}

function addUse(uses: Map<string, string[]>, imageId: string, name: string): void {
  const key = normalizeId(imageId);
  const current = uses.get(key);
  if (current === undefined) {
    uses.set(key, [name]);
  } else {
    current.push(name);
  }
}

function splitPair(line: string): { id: string; name: string } | undefined {
  const trimmed = line.trim();
  const match = /^(\S+)\s+(.*)$/.exec(trimmed);
  if (match === null) {
    return undefined;
  }
  const id = match[1];
  const name = match[2]?.trim();
  if (id === undefined || name === undefined || name.length === 0) {
    return undefined;
  }
  return { id, name };
}

async function readImageIds(engine: EngineAccess): Promise<Outcome<string[], never>> {
  const result = await readEngine(engine, {
    args: ["images", "--no-trunc", "--quiet", "--filter", "label=manamurl.image"],
  });
  switch (result.kind) {
    case "failure":
    case "unknown":
      return errorFromRead(result);
    case "success": {
      if (!result.value.found) {
        return success([]);
      }
      return success(uniqueLines(decodeOutput(result.value.item)));
    }
    default:
      return assertNever(result);
  }
}

async function readPodmanUses(
  engine: EngineAccess,
): Promise<Outcome<Map<string, string[]>, never>> {
  const uses = new Map<string, string[]>();
  const result = await readEngine(engine, {
    args: ["ps", "--all", "--no-trunc", "--format", "{{.ImageID}} {{.Names}}"],
  });
  switch (result.kind) {
    case "failure":
    case "unknown":
      return errorFromRead(result);
    case "success": {
      if (!result.value.found) {
        return success(uses);
      }
      for (const line of nonEmptyLines(decodeOutput(result.value.item))) {
        const pair = splitPair(line);
        if (pair !== undefined) {
          addUse(uses, pair.id, pair.name);
        }
      }
      return success(uses);
    }
    default:
      return assertNever(result);
  }
}

async function readDockerUses(
  engine: EngineAccess,
): Promise<Outcome<Map<string, string[]>, never>> {
  const uses = new Map<string, string[]>();
  const list = await readEngine(engine, {
    args: ["ps", "--all", "--no-trunc", "--quiet"],
  });
  switch (list.kind) {
    case "failure":
    case "unknown":
      return errorFromRead(list);
    case "success": {
      if (!list.value.found) {
        return success(uses);
      }
      const ids = uniqueLines(decodeOutput(list.value.item));
      if (ids.length === 0) {
        return success(uses);
      }
      const inspect = await readEngine(engine, {
        args: ["container", "inspect", "--format", "{{.Image}} {{.Name}}", ...ids],
      });
      switch (inspect.kind) {
        case "failure":
        case "unknown":
          return errorFromRead(inspect);
        case "success": {
          if (!inspect.value.found) {
            return unknown("bad_answer", CAUSE_TEXT.bad_answer);
          }
          for (const line of nonEmptyLines(decodeOutput(inspect.value.item))) {
            const pair = splitPair(line);
            if (pair === undefined) {
              continue;
            }
            const name = pair.name.startsWith("/") ? pair.name.slice(1) : pair.name;
            addUse(uses, pair.id, name);
          }
          return success(uses);
        }
        default:
          return assertNever(inspect);
      }
    }
    default:
      return assertNever(list);
  }
}

async function readUses(engine: EngineAccess): Promise<Outcome<Map<string, string[]>, never>> {
  switch (engine.kind) {
    case "podman":
      return await readPodmanUses(engine);
    case "docker":
      return await readDockerUses(engine);
    default:
      return assertNever(engine.kind);
  }
}

export async function listManamurlImages(
  engine: EngineAccess,
): Promise<Outcome<ManamurlImage[], EngineRefusal>> {
  const idsResult = await readImageIds(engine);
  switch (idsResult.kind) {
    case "failure":
    case "unknown":
      return idsResult;
    case "success": {
      const images: ManamurlImage[] = [];
      for (const id of idsResult.value) {
        const inspected = await inspectObject(engine, { kind: "image", name: id });
        switch (inspected.kind) {
          case "failure":
          case "unknown":
            return errorFromRead(inspected);
          case "success": {
            if (!inspected.value.found) {
              continue;
            }
            const data = inspected.value.item;
            const tags = readRepoTags(data.raw);
            switch (tags.kind) {
              case "failure":
              case "unknown":
                return tags;
              case "success": {
                const names = tags.value;
                const typeText = data.labels["manamurl.image"];
                if (!isImageType(typeText)) {
                  continue;
                }
                if (names.some((name) => !isManamurlImageName(name))) {
                  continue;
                }
                const harness = data.labels["manamurl.harness"];
                const version = data.labels["manamurl.version"];
                images.push({
                  id: data.id,
                  names,
                  type: typeText,
                  ...(harness === undefined ? {} : { harness }),
                  ...(version === undefined ? {} : { version }),
                  usedBy: [],
                });
                break;
              }
              default:
                return assertNever(tags);
            }
            break;
          }
          default:
            return assertNever(inspected);
        }
      }

      const usesResult = await readUses(engine);
      switch (usesResult.kind) {
        case "failure":
        case "unknown":
          return usesResult;
        case "success": {
          const uses = usesResult.value;
          for (const image of images) {
            image.usedBy = uses.get(normalizeId(image.id)) ?? [];
          }
          return success(images);
        }
        default:
          return assertNever(usesResult);
      }
    }
    default:
      return assertNever(idsResult);
  }
}
