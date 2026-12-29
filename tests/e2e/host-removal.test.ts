import { afterAll, expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import { changeEngine } from "../../src/controller/engine-results/engine";
import { type EngineObject, inspectObject } from "../../src/controller/engine-results/objects";
import { cleanHost } from "../../src/controller/hosts/host-cleanup";
import { buildImage, type ImageDefinition } from "../../src/controller/images/build";
import { imageName } from "../../src/controller/images/image-name";
import { forEachTarget } from "../../src/testing/e2e-target";

function helperDefinition(controllerId: string): ImageDefinition {
  return {
    type: "helper",
    files: [
      {
        path: "Containerfile",
        mode: 0o644,
        contents: new TextEncoder().encode("FROM scratch\n"),
      },
    ],
    args: {},
    labels: { "manamurl.test": controllerId },
  };
}

async function makeVolume(engine: EngineAccess, name: string, projectId: string): Promise<void> {
  const result = await changeEngine(engine, {
    args: [
      "volume",
      "create",
      "--label",
      "manamurl.managed=1",
      "--label",
      `manamurl.project=${projectId}`,
      name,
    ],
  });
  if (result.kind !== "success" || !result.value.found) {
    throw new Error(`could not create the volume ${name}`);
  }
}

async function makeImage(engine: EngineAccess, definition: ImageDefinition): Promise<string> {
  const name = imageName(definition);
  const result = await buildImage(engine, name, definition, {});
  if (result.kind !== "success") {
    const external = result.externalText === undefined ? "" : `: ${result.externalText}`;
    throw new Error(`could not build the image ${name}: ${result.message}${external}`);
  }
  return name;
}

async function cleanupObject(engine: EngineAccess, object: EngineObject): Promise<void> {
  const result = await removeObject(engine, object);
  if (result.kind !== "success") {
    throw new Error(`could not remove the ${object.kind} ${object.name}: ${result.message}`);
  }
}

forEachTarget("host removal", (target) => {
  let engineForCleanup: EngineAccess | undefined;
  let firstVolume = "";
  let firstImage = "";
  let secondContainer = "";
  let secondVolume = "";
  let secondImage = "";

  afterAll(async () => {
    const engine = engineForCleanup;
    if (engine === undefined) {
      return;
    }
    if (secondContainer !== "") {
      await cleanupObject(engine, { kind: "container", name: secondContainer });
    }
    if (secondVolume !== "") {
      await cleanupObject(engine, { kind: "volume", name: secondVolume });
    }
    if (secondImage !== "") {
      await cleanupObject(engine, { kind: "image", name: secondImage });
    }
    if (firstVolume !== "") {
      await cleanupObject(engine, { kind: "volume", name: firstVolume });
    }
    if (firstImage !== "") {
      await cleanupObject(engine, { kind: "image", name: firstImage });
    }
  });

  test("HST-58 HST-59: two controllers on one engine", async () => {
    const engine = target.engine;
    engineForCleanup = engine;
    const firstId = target.runId;
    const lastDigit = Number.parseInt(firstId.slice(-1), 16);
    const secondId = `${firstId.slice(0, -1)}${((lastDigit + 1) % 16).toString(16)}`;

    firstVolume = `manamurl-repo-${firstId}`;
    secondVolume = `manamurl-repo-${secondId}`;
    firstImage = await makeImage(engine, helperDefinition(firstId));
    secondImage = await makeImage(engine, helperDefinition(secondId));
    await makeVolume(engine, firstVolume, firstId);
    await makeVolume(engine, secondVolume, secondId);

    secondContainer = `manamurl-container-${secondId}`;
    const created = await changeEngine(engine, {
      args: [
        "create",
        "--name",
        secondContainer,
        "--volume",
        `${secondVolume}:/data`,
        secondImage,
        "/bin/true",
      ],
    });
    if (created.kind !== "success" || !created.value.found) {
      throw new Error(`could not create the container ${secondContainer}`);
    }

    const hostBefore = await inspectObject(engine, { kind: "volume", name: "manamurl-host" });
    if (hostBefore.kind !== "success") {
      throw new Error("could not inspect the volume manamurl-host");
    }
    const hadHostMark = hostBefore.value.found;

    await cleanHost(engine, new Set([firstId]), new Set([firstImage, secondImage]));

    const firstVolumeAfter = await inspectObject(engine, { kind: "volume", name: firstVolume });
    expect(firstVolumeAfter.kind).toBe("success");
    if (firstVolumeAfter.kind === "success") {
      expect(firstVolumeAfter.value.found).toBe(false);
    }
    const firstImageAfter = await inspectObject(engine, { kind: "image", name: firstImage });
    expect(firstImageAfter.kind).toBe("success");
    if (firstImageAfter.kind === "success") {
      expect(firstImageAfter.value.found).toBe(false);
    }

    const secondVolumeAfter = await inspectObject(engine, { kind: "volume", name: secondVolume });
    expect(secondVolumeAfter.kind).toBe("success");
    if (secondVolumeAfter.kind === "success") {
      expect(secondVolumeAfter.value.found).toBe(true);
    }
    const secondContainerAfter = await inspectObject(engine, {
      kind: "container",
      name: secondContainer,
    });
    expect(secondContainerAfter.kind).toBe("success");
    if (secondContainerAfter.kind === "success") {
      expect(secondContainerAfter.value.found).toBe(true);
    }
    const secondImageAfter = await inspectObject(engine, { kind: "image", name: secondImage });
    expect(secondImageAfter.kind).toBe("success");
    if (secondImageAfter.kind === "success") {
      expect(secondImageAfter.value.found).toBe(true);
    }

    if (hadHostMark) {
      const hostAfter = await inspectObject(engine, { kind: "volume", name: "manamurl-host" });
      expect(hostAfter.kind).toBe("success");
      if (hostAfter.kind === "success") {
        expect(hostAfter.value.found).toBe(true);
      }
    }
  });
});
