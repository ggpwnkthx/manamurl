import type { StoredCustomImage } from "../../shared/custom-image";
import type { ImageType } from "../../shared/image-type";
import { success } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { EngineAccess, EngineCall } from "../engine-results/engine";
import { type BuildSettings, baseImageDefinition } from "./base-image";
import type { ImageDefinition } from "./build";
import { customImageReference, getCustomImage } from "./custom-image";
import type { ImageBuilder, ImageRequest, ImageResult } from "./image-builder";
import { PINS, type Pins } from "./pins";
import {
  customWorkspaceImageDefinition,
  helperImageDefinition,
  type ManamurlFiles,
  workspaceImageDefinition,
} from "./workspace-image";

export type ImageProgress = { type: ImageType; line: string };

export type ImageSetRequest = {
  hostId: string;
  engine: EngineAccess;
  settings: BuildSettings;
  programs: ManamurlFiles;
  pins?: Pins;
  signal?: AbortSignal;
  onProgress: (progress: ImageProgress) => void;
  custom?: StoredCustomImage;
};

export type ImageSet = {
  base: string;
  helper: string;
  workspace: string;
  built: ImageType[];
};

type OutputHandler = NonNullable<EngineCall["onOutput"]>;

function progressOutput(type: ImageType, onProgress: ImageSetRequest["onProgress"]): OutputHandler {
  const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
  const buffers = { stdout: "", stderr: "" };
  return (chunk, stream) => {
    buffers[stream] += decoders[stream].decode(chunk, { stream: true });
    const lines = buffers[stream].split("\n");
    buffers[stream] = lines.pop() ?? "";
    let last = "";
    for (const raw of lines) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      if (line !== "") {
        last = line;
      }
    }
    if (last !== "") {
      onProgress({
        type,
        line: stripControlCharacters(outsideText(last, "service")),
      });
    }
  };
}

function requestFor(
  hostId: string,
  engine: EngineAccess,
  definition: ReturnType<typeof baseImageDefinition>,
  signal: AbortSignal | undefined,
  onOutput: OutputHandler,
): ImageRequest {
  return {
    hostId,
    engine,
    definition,
    onOutput,
    ...(signal === undefined ? {} : { signal }),
  };
}

export async function ensureWorkspaceImages(
  builder: ImageBuilder,
  request: ImageSetRequest,
): Promise<ImageResult<ImageSet>> {
  const built: ImageType[] = [];
  const { hostId, engine, settings, programs, onProgress, signal } = request;

  const baseResult = await builder.ensure(
    requestFor(
      hostId,
      engine,
      baseImageDefinition(settings, request.pins ?? PINS),
      signal,
      progressOutput("base", onProgress),
    ),
  );
  if (baseResult.kind !== "success") {
    return baseResult;
  }
  if (baseResult.value.built) {
    built.push("base");
  }
  const base = baseResult.value.name;

  const helperResult = await builder.ensure(
    requestFor(
      hostId,
      engine,
      helperImageDefinition(base, programs, settings),
      signal,
      progressOutput("helper", onProgress),
    ),
  );
  if (helperResult.kind !== "success") {
    return helperResult;
  }
  if (helperResult.value.built) {
    built.push("helper");
  }
  const helper = helperResult.value.name;

  const custom = request.custom;
  let workspaceDefinition: ImageDefinition;
  if (custom === undefined) {
    workspaceDefinition = workspaceImageDefinition(base, programs, settings);
  } else {
    const customResult = await getCustomImage(engine, custom, {
      ...(signal === undefined ? {} : { signal }),
      onOutput: progressOutput("workspace", onProgress),
    });
    if (customResult.kind !== "success") {
      return customResult;
    }
    workspaceDefinition = customWorkspaceImageDefinition(
      customImageReference(custom),
      base,
      programs,
      settings,
    );
  }
  const workspaceResult = await builder.ensure(
    requestFor(
      hostId,
      engine,
      workspaceDefinition,
      signal,
      progressOutput("workspace", onProgress),
    ),
  );
  if (workspaceResult.kind !== "success") {
    return workspaceResult;
  }
  if (workspaceResult.value.built) {
    built.push("workspace");
  }
  const workspace = workspaceResult.value.name;

  return success({ base, helper, workspace, built });
}
