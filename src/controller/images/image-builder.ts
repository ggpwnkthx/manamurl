import { assertNever } from "../../shared/bug";
import { type BuildReport, findBuildCause, LAST_OUTPUT_LINES } from "../../shared/build-failure";
import type { ImageType } from "../../shared/image-type";
import { CAUSE_TEXT, type Outcome, success, unknown } from "../../shared/outcome";
import type { EngineRefusal } from "../engine-results/classify";
import type { EngineAccess, EngineCall } from "../engine-results/engine";
import { buildImage, type ImageDefinition } from "./build";
import { imageName } from "./image-name";

export type BuildRefusal = EngineRefusal | "not_ours";

export type ImageRequest = {
  hostId: string;
  engine: EngineAccess;
  definition: ImageDefinition;
  signal?: AbortSignal;
  onOutput?: EngineCall["onOutput"];
};

export type BuiltImage = { name: string; id: string; built: boolean };

export type ImageResult<T> = Outcome<T, BuildRefusal> & { build?: BuildReport };

export type ImageBuilder = {
  ensure(request: ImageRequest): Promise<ImageResult<BuiltImage>>;
};

type Waiter = {
  readonly onOutput: EngineCall["onOutput"];
  readonly resolve: (result: ImageResult<BuiltImage>) => void;
  cleanup: () => void;
};

function createLineCollector(): {
  push(chunk: Uint8Array, stream: "stdout" | "stderr"): void;
  finish(): string[];
} {
  const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
  const buffers = { stdout: "", stderr: "" };
  const kept: string[] = [];
  const addLine = (line: string): void => {
    kept.push(line.endsWith("\r") ? line.slice(0, -1) : line);
    if (kept.length > LAST_OUTPUT_LINES) {
      kept.shift();
    }
  };
  return {
    push(chunk, stream) {
      buffers[stream] += decoders[stream].decode(chunk, { stream: true });
      let index = buffers[stream].indexOf("\n");
      while (index >= 0) {
        addLine(buffers[stream].slice(0, index));
        buffers[stream] = buffers[stream].slice(index + 1);
        index = buffers[stream].indexOf("\n");
      }
    },
    finish() {
      for (const stream of ["stdout", "stderr"] as const) {
        buffers[stream] += decoders[stream].decode();
        if (buffers[stream] !== "") {
          addLine(buffers[stream]);
          buffers[stream] = "";
        }
      }
      return [...kept];
    },
  };
}

function withBuildReport(
  result: Outcome<BuiltImage, BuildRefusal>,
  type: ImageType,
  lines: readonly string[],
): ImageResult<BuiltImage> {
  if (result.kind === "success") {
    return result;
  }
  if (result.kind === "unknown" && result.cause === "interrupted") {
    return result;
  }
  const keptText = lines.join("\n");
  const external = result.externalText;
  const text = external !== undefined && external !== "" ? `${keptText}\n${external}` : keptText;
  const unknownCause = result.kind === "unknown" ? result.cause : undefined;
  const cause = findBuildCause(text, unknownCause);
  return { ...result, build: { type, cause, lines } };
}

type BuildEntry = {
  readonly controller: AbortController;
  readonly waiters: Set<Waiter>;
};

function toBuiltImage(
  name: string,
  result: Outcome<{ data: { id: string }; made: boolean }, BuildRefusal>,
): Outcome<BuiltImage, BuildRefusal> {
  switch (result.kind) {
    case "success":
      return success({ name, id: result.value.data.id, built: result.value.made });
    case "failure":
      return result;
    case "unknown":
      return result;
    default:
      return assertNever(result);
  }
}

export function createImageBuilder(): ImageBuilder {
  const builds = new Map<string, BuildEntry>();

  function waitForBuild(
    entry: BuildEntry,
    key: string,
    request: ImageRequest,
  ): Promise<ImageResult<BuiltImage>> {
    return new Promise((resolve) => {
      const signal = request.signal;
      const waiter: Waiter = {
        onOutput: request.onOutput,
        resolve: (result) => {
          resolve(result);
        },
        cleanup: () => {},
      };
      const onAbort = (): void => {
        if (!entry.waiters.delete(waiter)) {
          return;
        }
        waiter.cleanup();
        waiter.resolve(unknownCause());
        if (entry.waiters.size === 0) {
          if (builds.get(key) === entry) {
            builds.delete(key);
          }
          entry.controller.abort();
        }
      };
      waiter.cleanup = () => {
        signal?.removeEventListener("abort", onAbort);
      };
      entry.waiters.add(waiter);
      if (signal !== undefined) {
        if (signal.aborted) {
          onAbort();
        } else {
          signal.addEventListener("abort", onAbort, { once: true });
        }
      }
    });
  }

  async function runBuild(
    entry: BuildEntry,
    key: string,
    name: string,
    request: ImageRequest,
  ): Promise<void> {
    try {
      const collector = createLineCollector();
      const outcome = await buildImage(request.engine, name, request.definition, {
        signal: entry.controller.signal,
        onOutput: (chunk, stream) => {
          collector.push(chunk, stream);
          for (const waiter of entry.waiters) {
            waiter.onOutput?.(chunk, stream);
          }
        },
      });
      const lines = collector.finish();
      const result = withBuildReport(toBuiltImage(name, outcome), request.definition.type, lines);
      const waiting = [...entry.waiters];
      entry.waiters.clear();
      for (const waiter of waiting) {
        waiter.cleanup();
        waiter.resolve(result);
      }
    } finally {
      if (builds.get(key) === entry) {
        builds.delete(key);
      }
    }
  }

  return {
    async ensure(request: ImageRequest): Promise<ImageResult<BuiltImage>> {
      if (request.signal?.aborted === true) {
        return unknownCause();
      }
      const name = imageName(request.definition);
      const key = `${request.hostId} ${name}`;
      let entry = builds.get(key);
      if (entry === undefined) {
        const created: BuildEntry = {
          controller: new AbortController(),
          waiters: new Set(),
        };
        builds.set(key, created);
        entry = created;
        void runBuild(created, key, name, request);
      }
      return await waitForBuild(entry, key, request);
    },
  };
}

function unknownCause(): Outcome<never, never> {
  return unknown("interrupted", CAUSE_TEXT.interrupted);
}
