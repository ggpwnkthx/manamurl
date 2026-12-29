import { type EngineAccess, readEngine } from "../../src/controller/engine-results/engine";
import { inspectObject } from "../../src/controller/engine-results/objects";
import type { BuildSettings } from "../../src/controller/images/base-image";
import { createImageBuilder, type ImageResult } from "../../src/controller/images/image-builder";
import {
  ensureWorkspaceImages,
  type ImageProgress,
  type ImageSet,
  type ImageSetRequest,
} from "../../src/controller/images/image-set";
import { DEFAULT_OS_IMAGE, PINS, type Pins } from "../../src/controller/images/pins";
import { productPrograms } from "../../src/controller/images/workspace-image";
import { assertNever, Bug } from "../../src/shared/bug";
import { buildFailureText } from "../../src/shared/build-failure";
import { systemClock } from "../../src/shared/clock";

function writeLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

function failStep(step: number, cause: string): number {
  process.stderr.write(`STEP ${step} FAILED: ${cause}\n`);
  return 1;
}

function processorType(): BuildSettings["processor"] {
  switch (process.arch) {
    case "x64":
      return "x86_64";
    case "arm64":
      return "arm64";
    default:
      throw new Bug(`the processor architecture ${process.arch} is not supported`);
  }
}

function integrityWithLastLetterChanged(integrity: string): string {
  if (!integrity.endsWith("==")) {
    throw new Bug(`the npm integrity value does not end with ==: ${integrity}`);
  }
  const lastIndex = integrity.length - 3;
  const letter = integrity[lastIndex];
  if (letter === undefined) {
    throw new Bug(`the npm integrity value has no letter before ==: ${integrity}`);
  }
  const replacement = letter === "A" ? "Q" : "A";
  return `${integrity.slice(0, lastIndex)}${replacement}${integrity.slice(lastIndex + 1)}`;
}

function changedPins(): Pins {
  return {
    ...PINS,
    packages: {
      ...PINS.packages,
      npm: {
        ...PINS.packages.npm,
        integrity: integrityWithLastLetterChanged(PINS.packages.npm.integrity),
      },
    },
  };
}

function failureCause(result: ImageResult<ImageSet>): string {
  if (result.kind === "success") {
    return "";
  }
  if (result.build !== undefined) {
    return buildFailureText(result.build).cause;
  }
  return result.kind === "unknown" ? `not known: ${result.message}` : result.message;
}

function printProgress(seenTypes: Set<string>, progress: ImageProgress): void {
  const isNewType = !seenTypes.has(progress.type);
  seenTypes.add(progress.type);
  if (isNewType || progress.line.startsWith("STEP")) {
    writeLine(`${progress.type}: ${progress.line}`);
  }
}

async function main(): Promise<number> {
  const engine: EngineAccess = {
    kind: "podman",
    program: "podman",
    route: { kind: "local" },
    clock: systemClock,
  };
  const builder = createImageBuilder();
  const settings: BuildSettings = {
    osImage: DEFAULT_OS_IMAGE,
    registry: "https://registry.npmjs.org",
    certificates: [],
    processor: processorType(),
  };
  const seenTypes = new Set<string>();
  const request: ImageSetRequest = {
    hostId: "local",
    engine,
    settings,
    programs: productPrograms(),
    onProgress: (progress) => {
      printProgress(seenTypes, progress);
    },
  };

  const first = await ensureWorkspaceImages(builder, request);
  if (first.kind !== "success") {
    return failStep(1, failureCause(first));
  }
  writeLine(
    `STEP 1 OK: base ${first.value.base}, helper ${first.value.helper}, workspace ${first.value.workspace}`,
  );

  for (const name of [first.value.base, first.value.helper, first.value.workspace]) {
    const inspected = await inspectObject(engine, { kind: "image", name });
    switch (inspected.kind) {
      case "success": {
        if (!inspected.value.found) {
          return failStep(2, `the image ${name} is absent`);
        }
        const data = inspected.value.item;
        writeLine(JSON.stringify({ name: data.name, labels: data.labels, id: data.id }));
        break;
      }
      case "failure":
        return failStep(2, inspected.message);
      case "unknown":
        return failStep(2, `not known: ${inspected.message}`);
      default:
        return assertNever(inspected);
    }
  }
  writeLine("STEP 2 OK: inspected base, helper and workspace images");

  const second = await ensureWorkspaceImages(builder, request);
  if (second.kind !== "success") {
    return failStep(3, failureCause(second));
  }
  if (second.value.built.length === 0) {
    writeLine("reused");
  } else {
    writeLine(`built: ${second.value.built.join(", ")}`);
  }
  writeLine("STEP 3 OK: made the images again");

  const denied = await ensureWorkspaceImages(builder, { ...request, pins: changedPins() });
  if (denied.kind === "success") {
    return failStep(4, "the build with a changed npm integrity succeeded");
  }
  if (denied.build === undefined) {
    return failStep(4, failureCause(denied));
  }
  const report = buildFailureText(denied.build);
  writeLine(`cause: ${report.cause}`);
  writeLine(`nextStep: ${report.nextStep}`);
  writeLine("STEP 4 OK: the changed npm integrity stopped the build");

  const run = await readEngine(engine, {
    args: ["run", "--rm", second.value.workspace, "id"],
  });
  switch (run.kind) {
    case "success": {
      if (!run.value.found) {
        return failStep(5, "the workspace image run gave no output");
      }
      writeLine(new TextDecoder().decode(run.value.item.stdout).trimEnd());
      break;
    }
    case "failure":
      return failStep(5, run.message);
    case "unknown":
      return failStep(5, `not known: ${run.message}`);
    default:
      return assertNever(run);
  }
  writeLine("STEP 5 OK: ran id in the workspace image");

  writeLine("M1-S3 DEMO PASSED");
  return 0;
}

process.exitCode = await main();
