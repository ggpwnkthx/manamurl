import { afterAll, beforeAll, expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { type EngineAccess, readEngine } from "../../src/controller/engine-results/engine";
import { buildImage } from "../../src/controller/images/build";
import { imageName } from "../../src/controller/images/image-name";
import { PINS } from "../../src/controller/images/pins";
import {
  customWorkspaceImageDefinition,
  productPrograms,
} from "../../src/controller/images/workspace-image";
import type { CommandOutput } from "../../src/controller/transport/host-command";
import { assertNever, Bug } from "../../src/shared/bug";
import { forEachTarget } from "../../src/testing/e2e-target";
import { OLD_OS_IMAGE } from "../../src/testing/old-system";
import { targetBaseImage, targetBuildSettings } from "../../src/testing/target-images";

const decoder = new TextDecoder();

async function runInImage(
  engine: EngineAccess,
  image: string,
  args: readonly string[],
): Promise<CommandOutput> {
  const result = await readEngine(engine, { args: ["run", "--rm", image, ...args] });
  switch (result.kind) {
    case "success":
      if (!result.value.found) {
        throw new Bug(`the command ${args.join(" ")} in the image ${image} gave no answer`);
      }
      return result.value.item;
    case "failure": {
      const external =
        result.externalText === undefined || result.externalText === ""
          ? ""
          : `: ${result.externalText}`;
      throw new Bug(
        `the command ${args.join(" ")} in the image ${image} failed: ${result.reason}: ${result.message}${external}`,
      );
    }
    case "unknown": {
      const external =
        result.externalText === undefined || result.externalText === ""
          ? ""
          : `: ${result.externalText}`;
      throw new Bug(
        `the command ${args.join(" ")} in the image ${image} is unknown: ${result.cause}: ${result.message}${external}`,
      );
    }
    default:
      return assertNever(result);
  }
}

function firstLine(output: CommandOutput): string {
  const text = decoder.decode(output.stdout);
  const end = text.indexOf("\n");
  return (end === -1 ? text : text.slice(0, end)).trim();
}

forEachTarget("older system", (target) => {
  let engine: EngineAccess | undefined;
  let baseImage: string | undefined;
  let customImage: string | undefined;

  beforeAll(async () => {
    const currentEngine = target.engine;
    engine = currentEngine;
    const base = await targetBaseImage(target);
    baseImage = base;
    const definition = customWorkspaceImageDefinition(
      OLD_OS_IMAGE,
      base,
      productPrograms(),
      targetBuildSettings(target),
    );
    const name = imageName(definition);
    customImage = name;
    const built = await buildImage(currentEngine, name, definition, {});
    switch (built.kind) {
      case "success":
        break;
      case "failure":
        throw new Bug(
          `could not build the custom image ${name}: ${built.reason}: ${built.message}`,
        );
      case "unknown":
        throw new Bug(`could not build the custom image ${name}: ${built.cause}: ${built.message}`);
      default:
        assertNever(built);
    }
  }, 2700000);

  afterAll(async () => {
    const currentEngine = engine;
    const currentImage = customImage;
    if (currentEngine === undefined || currentImage === undefined) {
      return;
    }
    const removed = await removeObject(currentEngine, { kind: "image", name: currentImage });
    switch (removed.kind) {
      case "success":
        break;
      case "failure":
        throw new Bug(
          `could not remove the custom image ${currentImage}: ${removed.reason}: ${removed.message}`,
        );
      case "unknown":
        throw new Bug(
          `could not remove the custom image ${currentImage}: ${removed.cause}: ${removed.message}`,
        );
      default:
        assertNever(removed);
    }
  });

  function currentEngine(): EngineAccess {
    if (engine === undefined) {
      throw new Bug("the test engine is not ready");
    }
    return engine;
  }

  function currentBaseImage(): string {
    if (baseImage === undefined) {
      throw new Bug("the base image is not ready");
    }
    return baseImage;
  }

  function currentCustomImage(): string {
    if (customImage === undefined) {
      throw new Bug("the custom image is not ready");
    }
    return customImage;
  }

  test("IMG-8: the image has an older C library", async () => {
    const oldOutput = await runInImage(currentEngine(), currentCustomImage(), ["ldd", "--version"]);
    expect(oldOutput.exitCode).toBe(0);
    const oldFirstLine = firstLine(oldOutput);
    expect(oldFirstLine.endsWith("2.31")).toBe(true);

    const baseOutput = await runInImage(currentEngine(), currentBaseImage(), ["ldd", "--version"]);
    expect(baseOutput.exitCode).toBe(0);
    const baseFirstLine = firstLine(baseOutput);
    const match = /(\d+)\.(\d+)$/.exec(baseFirstLine);
    if (match === null) {
      throw new Bug(`the base image ldd version has no version number: ${baseFirstLine}`);
    }
    expect(Number(match[2])).toBeGreaterThan(31);
  });

  test("IMG-8: each Manamurl program starts in the older system", async () => {
    const commands: readonly { name: string; args: readonly string[] }[] = [
      { name: "node", args: ["/opt/manamurl/bin/node", "--version"] },
      { name: "npm", args: ["/opt/manamurl/bin/npm", "--version"] },
      { name: "bun", args: ["/opt/manamurl/bin/bun", "--version"] },
      { name: "tini", args: ["/opt/manamurl/bin/tini", "--version"] },
      { name: "docker", args: ["/opt/manamurl/bin/docker", "--version"] },
      { name: "podman", args: ["/opt/manamurl/bin/podman", "--version"] },
      { name: "docker compose", args: ["/opt/manamurl/bin/docker", "compose", "version"] },
    ];
    for (const command of commands) {
      const output = await runInImage(currentEngine(), currentCustomImage(), command.args);
      expect(output.exitCode).toBe(0);
      const text = decoder.decode(output.stdout) + output.stderr;
      expect(text).toMatch(/\d/);
    }
  });

  test("IMG-8: a Node process can start a second one", async () => {
    const script =
      'console.log(require("node:child_process").execFileSync(process.execPath, ["--version"], { encoding: "utf8" }))';
    const output = await runInImage(currentEngine(), currentCustomImage(), [
      "/opt/manamurl/bin/node",
      "-e",
      script,
    ]);
    expect(output.exitCode).toBe(0);
    expect(decoder.decode(output.stdout).trim()).toBe(`v${PINS.packages.node.version}`);
  });

  test("IMG-8: the programs of the custom image keep their own library", async () => {
    const listing = await runInImage(currentEngine(), currentCustomImage(), ["/bin/ls", "/"]);
    expect(listing.exitCode).toBe(0);
    const environment = await runInImage(currentEngine(), currentCustomImage(), ["env"]);
    expect(environment.exitCode).toBe(0);
    const lines = decoder.decode(environment.stdout).split("\n");
    for (const line of lines) {
      expect(line.startsWith("LD_LIBRARY_PATH=")).toBe(false);
    }
  });
});
