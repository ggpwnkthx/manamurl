import { afterAll, beforeAll, expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { changeEngine, type EngineAccess } from "../../src/controller/engine-results/engine";
import { buildImage, type ImageDefinition } from "../../src/controller/images/build";
import { listManamurlImages } from "../../src/controller/images/image-list";
import { imageName } from "../../src/controller/images/image-name";
import { DEFAULT_OS_IMAGE } from "../../src/controller/images/pins";
import { pruneImages } from "../../src/controller/images/prune";
import { forEachTarget } from "../../src/testing/e2e-target";

function helperDefinition(label: string): ImageDefinition {
  const dockerfile = new TextEncoder().encode(`FROM ${DEFAULT_OS_IMAGE}\nCMD ["true"]\n`);
  return {
    type: "helper",
    files: [{ path: "Dockerfile", mode: 0o644, contents: dockerfile }],
    args: {},
    labels: { "manamurl.test": label },
  };
}

forEachTarget("image upkeep", (target) => {
  let engine: EngineAccess | undefined;
  const imageNamesToRemove: string[] = [];
  const containersToRemove: string[] = [];

  beforeAll(() => {
    engine = target.engine;
  });

  afterAll(async () => {
    if (engine === undefined) {
      return;
    }
    for (const name of containersToRemove) {
      const result = await removeObject(engine, { kind: "container", name });
      expect(result.kind).toBe("success");
    }
    for (const name of imageNamesToRemove) {
      const result = await removeObject(engine, { kind: "image", name });
      expect(result.kind).toBe("success");
    }
  });

  test("IMG-37: the real engine gives the images and their use", async () => {
    engine = target.engine;
    const runId = target.runId;
    const firstDefinition = helperDefinition(`${runId}-1`);
    const secondDefinition = helperDefinition(`${runId}-2`);
    const firstImage = imageName(firstDefinition);
    const secondImage = imageName(secondDefinition);
    imageNamesToRemove.push(firstImage, secondImage);

    const firstBuild = await buildImage(engine, firstImage, firstDefinition, {});
    expect(firstBuild.kind).toBe("success");
    const secondBuild = await buildImage(engine, secondImage, secondDefinition, {});
    expect(secondBuild.kind).toBe("success");

    const containerName = `manamurl-test-${runId}`;
    containersToRemove.push(containerName);
    const created = await changeEngine(engine, {
      args: ["create", "--name", containerName, firstImage],
    });
    expect(created.kind).toBe("success");

    const result = await listManamurlImages(engine);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      return;
    }
    const first = result.value.find((image) => image.names.includes(firstImage));
    const second = result.value.find((image) => image.names.includes(secondImage));
    expect(first).toBeDefined();
    expect(second).toBeDefined();
    expect(first?.usedBy).toEqual([containerName]);
    expect(second?.usedBy).toEqual([]);
  });

  test("IMG-34: the real engine keeps a used image", async () => {
    engine = target.engine;
    const runId = target.runId;
    const firstDefinition = helperDefinition(`${runId}-prune-1`);
    const secondDefinition = helperDefinition(`${runId}-prune-2`);
    const thirdDefinition = helperDefinition(`${runId}-prune-3`);
    const firstImage = imageName(firstDefinition);
    const secondImage = imageName(secondDefinition);
    const thirdImage = imageName(thirdDefinition);
    imageNamesToRemove.push(firstImage, secondImage, thirdImage);

    const firstBuild = await buildImage(engine, firstImage, firstDefinition, {});
    expect(firstBuild.kind).toBe("success");
    const secondBuild = await buildImage(engine, secondImage, secondDefinition, {});
    expect(secondBuild.kind).toBe("success");
    const thirdBuild = await buildImage(engine, thirdImage, thirdDefinition, {});
    expect(thirdBuild.kind).toBe("success");

    const containerName = `manamurl-test-prune-${runId}`;
    containersToRemove.push(containerName);
    const created = await changeEngine(engine, {
      args: ["create", "--name", containerName, secondImage],
    });
    expect(created.kind).toBe("success");

    const listed = await listManamurlImages(engine);
    expect(listed.kind).toBe("success");
    if (listed.kind !== "success") {
      return;
    }
    const madeNames = new Set([firstImage, secondImage, thirdImage]);
    const currentNames = new Set<string>([firstImage]);
    for (const image of listed.value) {
      if (image.names.some((name) => madeNames.has(name))) {
        continue;
      }
      for (const name of image.names) {
        currentNames.add(name);
      }
    }

    const result = await pruneImages(engine, {
      currentNames,
      lastGood: new Map(),
      keptVersions: new Map(),
    });
    expect(result.kind).toBe("success");

    const after = await listManamurlImages(engine);
    expect(after.kind).toBe("success");
    if (after.kind !== "success") {
      return;
    }
    const hasName = (name: string): boolean =>
      after.value.some((image) => image.names.includes(name));
    expect(hasName(firstImage)).toBe(true);
    expect(hasName(secondImage)).toBe(true);
    expect(hasName(thirdImage)).toBe(false);
  });
});
