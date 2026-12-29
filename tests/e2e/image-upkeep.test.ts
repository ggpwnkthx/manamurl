import { afterAll, expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { changeEngine, type EngineAccess } from "../../src/controller/engine-results/engine";
import { buildImage, type ImageDefinition } from "../../src/controller/images/build";
import { listManamurlImages } from "../../src/controller/images/image-list";
import { imageName } from "../../src/controller/images/image-name";
import { DEFAULT_OS_IMAGE } from "../../src/controller/images/pins";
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
  let containerToRemove: string | undefined;

  afterAll(async () => {
    if (engine === undefined) {
      return;
    }
    if (containerToRemove !== undefined) {
      const result = await removeObject(engine, { kind: "container", name: containerToRemove });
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
    containerToRemove = containerName;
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
});
