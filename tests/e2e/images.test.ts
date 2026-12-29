import { afterAll, expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { buildImage, type ImageDefinition } from "../../src/controller/images/build";
import { HELPER_CONTAINERFILE } from "../../src/controller/images/image-files";
import { DEFAULT_OS_IMAGE } from "../../src/controller/images/pins";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";

const encoder = new TextEncoder();

function configUser(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || !("Config" in raw)) {
    return undefined;
  }
  const config = raw.Config;
  if (typeof config !== "object" || config === null || !("User" in config)) {
    return undefined;
  }
  return config.User;
}

forEachTarget("images", (target) => {
  let name: string | undefined;
  let engine: E2eTarget["engine"] | undefined;
  const definition: ImageDefinition = {
    type: "helper",
    files: [
      {
        path: "Dockerfile",
        mode: 0o644,
        contents: encoder.encode(HELPER_CONTAINERFILE),
      },
    ],
    args: { FROM_IMAGE: DEFAULT_OS_IMAGE },
    labels: {},
  };

  afterAll(async () => {
    if (name !== undefined && engine !== undefined) {
      const removed = await removeObject(engine, { kind: "image", name });
      expect(removed.kind).toBe("success");
    }
  });

  test("IMG-22: the image is on the host with its labels", async () => {
    engine = target.engine;
    name = `localhost/manamurl-test-${target.runId}:helper`;
    const built = await buildImage(engine, name, definition, {});
    expect(built.kind).toBe("success");

    const inspected = await inspectObject(engine, { kind: "image", name });
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success") {
      expect(inspected.value.found).toBe(true);
      if (inspected.value.found) {
        const item = inspected.value.item;
        expect(item.labels["manamurl.managed"]).toBe("1");
        expect(item.labels["manamurl.image"]).toBe("helper");
        expect(configUser(item.raw)).toBe("59000:59000");
      }
    }
  });
});
