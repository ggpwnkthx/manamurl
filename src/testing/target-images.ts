import { type BuildSettings, baseImageDefinition } from "../controller/images/base-image";
import { createImageBuilder } from "../controller/images/image-builder";
import { DEFAULT_OS_IMAGE, PINS } from "../controller/images/pins";
import { Bug } from "../shared/bug";
import type { E2eTarget } from "./e2e-target";

const imageBuilder = createImageBuilder();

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

export function targetBuildSettings(target: E2eTarget): BuildSettings {
  void target;
  return {
    osImage: DEFAULT_OS_IMAGE,
    registry: "https://registry.npmjs.org",
    certificates: [],
    processor: processorType(),
  };
}

export async function targetBaseImage(target: E2eTarget): Promise<string> {
  const result = await imageBuilder.ensure({
    hostId: target.name,
    engine: target.engine,
    definition: baseImageDefinition(targetBuildSettings(target), PINS),
  });
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value.name;
}
