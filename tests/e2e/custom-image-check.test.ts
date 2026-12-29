import { afterAll, beforeAll, expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { readEngine } from "../../src/controller/engine-results/engine";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { buildImage } from "../../src/controller/images/build";
import {
  type BuiltImage,
  createImageBuilder,
  type ImageResult,
} from "../../src/controller/images/image-builder";
import { imageName } from "../../src/controller/images/image-name";
import { DEFAULT_OS_IMAGE } from "../../src/controller/images/pins";
import {
  customWorkspaceImageDefinition,
  productPrograms,
} from "../../src/controller/images/workspace-image";
import { buildFailureText } from "../../src/shared/build-failure";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { targetBaseImage, targetBuildSettings } from "../../src/testing/target-images";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

type BuildOutcome = Awaited<ReturnType<typeof buildImage>>;

const DNF_SCRIPT = [
  "#!/bin/sh",
  "set -eu",
  'echo "$*" > /dnf-arguments',
  "cat > /usr/bin/git <<'GIT'",
  "#!/bin/sh",
  'echo "git version 0"',
  "GIT",
  "chmod 755 /usr/bin/git",
  "",
].join("\n");

function dnfDockerfile(): string {
  return [
    `FROM ${DEFAULT_OS_IMAGE}`,
    "USER 0:0",
    "RUN rm -f /usr/bin/apt-get",
    "COPY dnf /usr/bin/dnf",
    "USER 1000",
    "",
  ].join("\n");
}

function noAptDockerfile(): string {
  return [`FROM ${DEFAULT_OS_IMAGE}`, "USER 0:0", "RUN rm /usr/bin/apt-get", ""].join("\n");
}

function noGlibcDockerfile(): string {
  return [
    `FROM ${DEFAULT_OS_IMAGE}`,
    "USER 0:0",
    "RUN apt-get update && apt-get install --yes busybox-static",
    "FROM scratch",
    "COPY --from=0 /usr/bin/busybox /bin/sh",
    "",
  ].join("\n");
}

async function runInImage(
  engine: E2eTarget["engine"],
  image: string,
  program: string,
  args: readonly string[] = [],
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const result = await readEngine(engine, {
    args: ["run", "--rm", "--entrypoint", program, image, ...args],
    timeLimitMs: 120000,
  });
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  expect(result.value.found).toBe(true);
  if (!result.value.found) {
    throw new Error("the container gave no output");
  }
  const item = result.value.item;
  return {
    exitCode: item.exitCode,
    stdout: decoder.decode(item.stdout),
    stderr: item.stderr,
  };
}

function requireBuild(value: BuildOutcome | undefined): BuildOutcome {
  if (value === undefined) {
    throw new Error("the image was not built");
  }
  return value;
}

function requireImageResult(value: ImageResult<BuiltImage> | undefined): ImageResult<BuiltImage> {
  if (value === undefined) {
    throw new Error("the custom image build did not run");
  }
  return value;
}

function buildCause(result: ImageResult<BuiltImage>): string {
  if (result.build === undefined) {
    throw new Error("the failed build has no build report");
  }
  return buildFailureText(result.build).cause;
}

forEachTarget("custom image check", (target) => {
  let engine: E2eTarget["engine"] | undefined;
  const testImages: string[] = [];
  let dnfImageBuild: BuildOutcome | undefined;
  let aptBuild: BuildOutcome | undefined;
  let dnfBuild: BuildOutcome | undefined;
  let aptImage = "";
  let dnfWorkspaceImage = "";
  let noAptWorkspaceImage = "";
  let noGlibcWorkspaceImage = "";
  let noAptBuild: ImageResult<BuiltImage> | undefined;
  let noGlibcBuild: ImageResult<BuiltImage> | undefined;

  const currentEngine = (): E2eTarget["engine"] => {
    if (engine === undefined) {
      throw new Error("the test engine is not opened");
    }
    return engine;
  };

  beforeAll(async () => {
    engine = target.engine;
    const base = await targetBaseImage(target);
    const settings = targetBuildSettings(target);
    const programs = productPrograms();

    const dnfImage = `localhost/manamurl-e2e-${target.runId}:custom-check-dnf`;
    testImages.push(dnfImage);
    dnfImageBuild = await buildImage(
      engine,
      dnfImage,
      {
        type: "base",
        files: [
          { path: "Dockerfile", mode: 0o644, contents: encoder.encode(dnfDockerfile()) },
          { path: "dnf", mode: 0o755, contents: encoder.encode(DNF_SCRIPT) },
        ],
        args: {},
        labels: {},
      },
      {},
    );

    aptImage = `localhost/manamurl-e2e-${target.runId}:custom-check-apt`;
    testImages.push(aptImage);
    aptBuild = await buildImage(
      engine,
      aptImage,
      customWorkspaceImageDefinition(DEFAULT_OS_IMAGE, base, programs, settings),
      {},
    );

    dnfWorkspaceImage = `localhost/manamurl-e2e-${target.runId}:custom-check-dnf-workspace`;
    testImages.push(dnfWorkspaceImage);
    dnfBuild = await buildImage(
      engine,
      dnfWorkspaceImage,
      customWorkspaceImageDefinition(dnfImage, base, programs, settings),
      {},
    );

    const noAptImage = `localhost/manamurl-e2e-${target.runId}:custom-check-no-apt`;
    testImages.push(noAptImage);
    const noAptTestImage = await buildImage(
      engine,
      noAptImage,
      {
        type: "base",
        files: [{ path: "Dockerfile", mode: 0o644, contents: encoder.encode(noAptDockerfile()) }],
        args: {},
        labels: {},
      },
      {},
    );
    if (noAptTestImage.kind !== "success") {
      throw new Error(noAptTestImage.message);
    }

    const noGlibcImage = `localhost/manamurl-e2e-${target.runId}:custom-check-no-glibc`;
    testImages.push(noGlibcImage);
    const noGlibcTestImage = await buildImage(
      engine,
      noGlibcImage,
      {
        type: "base",
        files: [{ path: "Dockerfile", mode: 0o644, contents: encoder.encode(noGlibcDockerfile()) }],
        args: {},
        labels: {},
      },
      {},
    );
    if (noGlibcTestImage.kind !== "success") {
      throw new Error(noGlibcTestImage.message);
    }

    const builder = createImageBuilder();

    const noAptDefinition = customWorkspaceImageDefinition(noAptImage, base, programs, settings);
    noAptWorkspaceImage = imageName(noAptDefinition);
    testImages.push(noAptWorkspaceImage);
    noAptBuild = await builder.ensure({
      hostId: target.name,
      engine,
      definition: noAptDefinition,
    });

    const noGlibcDefinition = customWorkspaceImageDefinition(
      noGlibcImage,
      base,
      programs,
      settings,
    );
    noGlibcWorkspaceImage = imageName(noGlibcDefinition);
    testImages.push(noGlibcWorkspaceImage);
    noGlibcBuild = await builder.ensure({
      hostId: target.name,
      engine,
      definition: noGlibcDefinition,
    });
  }, 2700000);

  afterAll(async () => {
    const current = engine;
    if (current === undefined) {
      return;
    }
    for (const name of [...testImages].reverse()) {
      const removed = await removeObject(current, { kind: "image", name });
      expect(removed.kind).toBe("success");
    }
  });

  test("IMG-10: git comes from apt-get", async () => {
    const built = requireBuild(aptBuild);
    expect(built.kind).toBe("success");
    if (built.kind !== "success") {
      throw new Error(built.message);
    }
    const version = await runInImage(currentEngine(), aptImage, "git", ["--version"]);
    expect(version.exitCode).toBe(0);
    expect(version.stdout.startsWith("git version 2")).toBe(true);
  });

  test("IMG-10: git comes from dnf", async () => {
    const image = requireBuild(dnfImageBuild);
    expect(image.kind).toBe("success");
    const built = requireBuild(dnfBuild);
    expect(built.kind).toBe("success");
    if (built.kind !== "success") {
      throw new Error(built.message);
    }
    const argumentsFile = await runInImage(currentEngine(), dnfWorkspaceImage, "cat", [
      "/dnf-arguments",
    ]);
    expect(argumentsFile.exitCode).toBe(0);
    expect(argumentsFile.stdout.trim()).toBe("install --assumeyes git");
  });

  test("IMG-3: the custom workspace image has the user of the agent", async () => {
    const built = requireBuild(dnfBuild);
    expect(built.kind).toBe("success");
    if (built.kind !== "success") {
      throw new Error(built.message);
    }
    const identity = await runInImage(currentEngine(), dnfWorkspaceImage, "id");
    expect(identity.exitCode).toBe(0);
    expect(identity.stdout.trim()).toBe("uid=59000(agent) gid=59000(agent) groups=59000(agent)");
    const version = await runInImage(currentEngine(), dnfWorkspaceImage, "cat", [
      "/opt/manamurl/version",
    ]);
    expect(version.exitCode).toBe(0);
  });

  test("IMG-9: an image without glibc stops the build", async () => {
    const result = requireImageResult(noGlibcBuild);
    expect(result.kind).not.toBe("success");
    expect(buildCause(result)).toBe(
      "A custom image that does not have the necessary programs: glibc",
    );
    const inspected = await inspectObject(currentEngine(), {
      kind: "image",
      name: noGlibcWorkspaceImage,
    });
    expect(inspected.kind).toBe("success");
    if (inspected.kind !== "success") {
      throw new Error(inspected.message);
    }
    expect(inspected.value.found).toBe(false);
  });

  test("IMG-11: an image without a way to get git stops the build", () => {
    const result = requireImageResult(noAptBuild);
    expect(result.kind).not.toBe("success");
    expect(buildCause(result)).toBe(
      "A custom image that does not have the necessary programs: git, apt-get or dnf",
    );
  });
});
