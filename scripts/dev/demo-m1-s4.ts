import { changeEngine, type EngineAccess } from "../../src/controller/engine-results/engine";
import type { BuildSettings } from "../../src/controller/images/base-image";
import { requestCustomImage } from "../../src/controller/images/custom-image";
import { createImageBuilder, type ImageResult } from "../../src/controller/images/image-builder";
import {
  ensureWorkspaceImages,
  type ImageProgress,
  type ImageSet,
  type ImageSetRequest,
} from "../../src/controller/images/image-set";
import { DEFAULT_OS_IMAGE } from "../../src/controller/images/pins";
import { selectImage } from "../../src/controller/images/select-image";
import {
  customWorkspaceImageDefinition,
  productPrograms,
} from "../../src/controller/images/workspace-image";
import { Bug } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { customImageLine } from "../../src/shared/custom-image";
import type { Outcome } from "../../src/shared/outcome";
import {
  type ContainerRegistry,
  startContainerRegistry,
} from "../../src/testing/container-registry";

function writeLine(text: string): void {
  process.stdout.write(`${text}\n`);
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

function causeOf(result: Outcome<unknown, string>): string {
  if (result.kind === "unknown") {
    return `not known: ${result.message}`;
  }
  if (result.kind === "failure") {
    return result.message;
  }
  return "";
}

function builtNames(images: ImageSet): string[] {
  const names: string[] = [];
  for (const type of images.built) {
    switch (type) {
      case "base":
        names.push(images.base);
        break;
      case "helper":
        names.push(images.helper);
        break;
      case "workspace":
        names.push(images.workspace);
        break;
      default:
        break;
    }
  }
  return names;
}

async function main(): Promise<number> {
  const registry: ContainerRegistry = await startContainerRegistry();
  let pushedDigest: string | undefined;
  let pulledImage: string | undefined;
  const createdImages: string[] = [];

  try {
    const engine: EngineAccess = {
      kind: "podman",
      program: "podman",
      route: { kind: "local", env: registry.engineEnvironment() },
      clock: systemClock,
    };
    const settings: BuildSettings = {
      osImage: DEFAULT_OS_IMAGE,
      registry: "https://registry.npmjs.org",
      certificates: [],
      processor: processorType(),
    };

    const removeImage = async (name: string): Promise<void> => {
      await changeEngine(engine, { args: ["rmi", name] });
    };

    const fail = async (step: number, cause: string): Promise<number> => {
      process.stderr.write(`STEP ${step} FAILED: ${cause}\n`);
      if (pushedDigest !== undefined) {
        registry.remove("demo", pushedDigest);
        pushedDigest = undefined;
      }
      if (pulledImage !== undefined) {
        await removeImage(pulledImage);
        pulledImage = undefined;
      }
      while (createdImages.length > 0) {
        const name = createdImages.pop();
        if (name !== undefined) {
          await removeImage(name);
        }
      }
      return 1;
    };

    const pushed = registry.push("demo", "1", {
      "hello.txt": "Hello from the custom image.\n",
    });
    pushedDigest = pushed.digest;
    pulledImage = `${registry.address}/demo:1`;
    const custom = await requestCustomImage(engine, pulledImage, systemClock);
    if (custom.kind !== "success") {
      return await fail(1, causeOf(custom));
    }
    writeLine(customImageLine(custom.value));
    writeLine(`STEP 1 OK: requested the custom image ${custom.value.name}`);

    const builder = createImageBuilder();
    const onProgress = (_progress: ImageProgress): void => {};
    const request: ImageSetRequest = {
      hostId: "local",
      engine,
      settings,
      programs: productPrograms(),
      onProgress,
    };
    const images: ImageResult<ImageSet> = await ensureWorkspaceImages(builder, request);
    if (images.kind !== "success") {
      return await fail(2, causeOf(images));
    }
    const productBuilt = builtNames(images.value);
    createdImages.push(...productBuilt);

    const productDefinition = customWorkspaceImageDefinition(
      DEFAULT_OS_IMAGE,
      images.value.base,
      productPrograms(),
      settings,
    );
    const definition = {
      ...productDefinition,
      labels: { ...productDefinition.labels, "manamurl.demo": "1" },
    };
    const customImage = await builder.ensure({
      hostId: "local",
      engine,
      definition,
    });
    if (customImage.kind !== "success") {
      return await fail(2, causeOf(customImage));
    }
    if (customImage.value.built) {
      createdImages.push(customImage.value.name);
    }
    writeLine(customImage.value.name);
    writeLine(`STEP 2 OK: built custom workspace image ${customImage.value.name}`);

    const on = selectImage({
      workspace: "demo",
      start: "other_start",
      newerImages: true,
      currentName: "new",
      lastName: "old",
      lastImage: "present",
    });
    if (on.kind !== "success") {
      return await fail(3, causeOf(on));
    }
    const off = selectImage({
      workspace: "demo",
      start: "other_start",
      newerImages: false,
      currentName: "new",
      lastName: "old",
      lastImage: "present",
    });
    if (off.kind !== "success") {
      return await fail(3, causeOf(off));
    }
    writeLine(`on: ${on.value.name}`);
    writeLine(`off: ${off.value.name}`);
    writeLine("STEP 3 OK: selected the image with newer images on and off");

    writeLine("M1-S4 DEMO PASSED");
    return 0;
  } finally {
    await registry.stop();
  }
}

process.exitCode = await main();
