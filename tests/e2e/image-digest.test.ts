import { afterAll, beforeAll, expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { buildImage, type ImageDefinition } from "../../src/controller/images/build";
import { HELPER_CONTAINERFILE } from "../../src/controller/images/image-files";
import { imageName } from "../../src/controller/images/image-name";
import { pullImage } from "../../src/controller/images/pull";
import {
  type ContainerRegistry,
  type PushedImage,
  startContainerRegistry,
} from "../../src/testing/container-registry";
import { forEachTarget } from "../../src/testing/e2e-target";

forEachTarget("image digest", (target) => {
  const encoder = new TextEncoder();
  const tag = "1";
  let name: string;
  let registry: ContainerRegistry;
  let registryEngineAccess: EngineAccess;
  let pushed: PushedImage;
  let reference: string;
  let helperDefinition: ImageDefinition;
  let helperName: string;

  const registryEngine = (): EngineAccess => ({
    ...target.engine,
    route: {
      ...target.engine.route,
      env: { ...target.engine.route.env, ...registry.engineEnvironment() },
    },
  });

  beforeAll(async () => {
    name = `manamurl-test-${target.runId}`;
    registry = await startContainerRegistry();
    registryEngineAccess = registryEngine();
    pushed = registry.push(name, tag, { "hello.txt": "hello" });
    reference = `${registry.address}/${name}@${pushed.digest}`;
    helperDefinition = {
      type: "helper",
      files: [
        { path: "Containerfile", mode: 0o644, contents: encoder.encode(HELPER_CONTAINERFILE) },
      ],
      args: { FROM_IMAGE: reference },
      labels: {},
    };
    helperName = imageName(helperDefinition);
  });

  afterAll(async () => {
    if (registry === undefined) {
      return;
    }
    await removeObject(registryEngineAccess, { kind: "image", name: reference });
    await removeObject(registryEngineAccess, { kind: "image", name: helperName });
    await registry.stop();
  });

  test("TST-60: an image that does not match its digest is refused", async () => {
    registry.server.setMode({ kind: "change_one_byte", path: pushed.layerPath });
    const damagedLayer = await pullImage(registryEngineAccess, reference, {});
    expect(damagedLayer.kind).not.toBe("success");
    const afterLayer = await inspectObject(registryEngineAccess, {
      kind: "image",
      name: reference,
    });
    expect(afterLayer.kind).toBe("success");
    if (afterLayer.kind === "success") {
      expect(afterLayer.value.found).toBe(false);
    }

    registry.server.setMode({ kind: "change_one_byte", path: pushed.manifestPath });
    const damagedManifest = await pullImage(registryEngineAccess, reference, {});
    expect(damagedManifest.kind).not.toBe("success");
    const afterManifest = await inspectObject(registryEngineAccess, {
      kind: "image",
      name: reference,
    });
    expect(afterManifest.kind).toBe("success");
    if (afterManifest.kind === "success") {
      expect(afterManifest.value.found).toBe(false);
    }
  });

  test("TST-60: a build from a damaged operating system image makes no image", async () => {
    registry.server.setMode({ kind: "change_one_byte", path: pushed.layerPath });
    const built = await buildImage(registryEngineAccess, helperName, helperDefinition, {});
    expect(built.kind).not.toBe("success");
    const inspected = await inspectObject(registryEngineAccess, {
      kind: "image",
      name: helperName,
    });
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success") {
      expect(inspected.value.found).toBe(false);
    }
  });

  test("TST-60: the undamaged image is accepted", async () => {
    registry.server.setMode({ kind: "normal" });

    const pulled = await pullImage(registryEngineAccess, reference, {});
    expect(pulled.kind).toBe("success");
    const inspected = await inspectObject(registryEngineAccess, { kind: "image", name: reference });
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success") {
      expect(inspected.value.found).toBe(true);
    }
  });
});
