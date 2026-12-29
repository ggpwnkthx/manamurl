import { afterEach, describe, expect, test } from "bun:test";
import type { FakeAnswer, FakeEngine, FakeRule } from "../../testing/fake-engine/fake-engine";
import { makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import { listManamurlImages } from "./image-list";
import { imageName } from "./image-name";

const IMAGE_LIST_ARGS = [
  "images",
  "--no-trunc",
  "--quiet",
  "--filter",
  "label=manamurl.image",
] as const;

const PODMAN_PS_ARGS = [
  "ps",
  "--all",
  "--no-trunc",
  "--format",
  "{{.ImageID}} {{.Names}}",
] as const;
const DOCKER_PS_ARGS = ["ps", "--all", "--no-trunc", "--quiet"] as const;
const DOCKER_INSPECT_FORMAT = "{{.Image}} {{.Name}}";

const cleanups: FakeEngine[] = [];

afterEach(() => {
  for (const fake of cleanups) {
    fake.remove();
  }
  cleanups.length = 0;
});

function access(fake: FakeEngine, kind: "podman" | "docker"): EngineAccess {
  return {
    kind,
    program: fake.program,
    route: { kind: "local" },
    clock: new TestClock(0),
  };
}

async function fake(kind: "podman" | "docker", rules: FakeRule[]): Promise<FakeEngine> {
  const engine = await makeFakeEngine(kind);
  cleanups.push(engine);
  engine.setRules(rules);
  return engine;
}

function imageInspect(
  id: string,
  imageType: string,
  repoTags: string[] | null,
  extra: Record<string, unknown> = {},
): FakeAnswer {
  return {
    stdout: JSON.stringify([
      {
        Id: id,
        RepoTags: repoTags,
        Config: { Labels: { "manamurl.image": imageType } },
        ...extra,
      },
    ]),
  };
}

function rule(match: readonly string[], answer: FakeAnswer): FakeRule {
  return { match, answer };
}

function definition(type: "base" | "helper", labels: Record<string, string> = {}) {
  return { type, files: [], args: {}, labels } as const;
}

describe("listManamurlImages", () => {
  test("IMG-37: an image of a different program is not in the list", async () => {
    const otherId = "image-other";
    const shopId = "image-shop";
    const oursId = "image-ours";
    const oursName = imageName(definition("base"));
    const engine = await fake("podman", [
      rule(IMAGE_LIST_ARGS, { stdout: `${otherId}\n${shopId}\n${oursId}\n` }),
      rule(["image", "inspect", otherId], imageInspect(otherId, "other", [oursName])),
      rule(["image", "inspect", shopId], imageInspect(shopId, "base", ["localhost/shop:1"])),
      rule(["image", "inspect", oursId], imageInspect(oursId, "base", [oursName])),
      rule(PODMAN_PS_ARGS, { stdout: "" }),
    ]);

    const result = await listManamurlImages(access(engine, "podman"));

    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      return;
    }
    expect(result.value).toHaveLength(1);
    expect(result.value[0]?.id).toBe(oursId);
    expect(result.value[0]?.names).toEqual([oursName]);
    expect(result.value[0]?.type).toBe("base");
    expect(result.value[0]?.usedBy).toEqual([]);
  });

  test("IMG-37: a list that is not complete is not known", async () => {
    const firstId = "image-first";
    const secondId = "image-second";
    const firstName = imageName(definition("base"));

    const inspectEngine = await fake("podman", [
      rule(IMAGE_LIST_ARGS, { stdout: `${firstId}\n${secondId}\n` }),
      rule(["image", "inspect", firstId], imageInspect(firstId, "base", [firstName])),
      rule(["image", "inspect", secondId], { stdout: "xyz", exitCode: 125 }),
      rule(PODMAN_PS_ARGS, { stdout: "" }),
    ]);
    const inspectResult = await listManamurlImages(access(inspectEngine, "podman"));
    expect(inspectResult.kind).toBe("unknown");
    if (inspectResult.kind === "unknown") {
      expect(inspectResult.cause).toBe("error_text_not_known");
    }

    const psEngine = await fake("podman", [
      rule(IMAGE_LIST_ARGS, { stdout: `${firstId}\n` }),
      rule(["image", "inspect", firstId], imageInspect(firstId, "base", [firstName])),
      rule(PODMAN_PS_ARGS, { stdout: "xyz", exitCode: 125 }),
    ]);
    const psResult = await listManamurlImages(access(psEngine, "podman"));
    expect(psResult.kind).toBe("unknown");
    if (psResult.kind === "unknown") {
      expect(psResult.cause).toBe("error_text_not_known");
    }
  });

  test("IMG-37: a container of each program counts as a use", async () => {
    const id = "image-used";
    const name = imageName(definition("base"));

    const podmanEngine = await fake("podman", [
      rule(IMAGE_LIST_ARGS, { stdout: `${id}\n` }),
      rule(["image", "inspect", id], imageInspect(id, "base", [name])),
      rule(PODMAN_PS_ARGS, { stdout: `${id} shop\n` }),
    ]);
    const podmanResult = await listManamurlImages(access(podmanEngine, "podman"));
    expect(podmanResult.kind).toBe("success");
    if (podmanResult.kind === "success") {
      expect(podmanResult.value[0]?.usedBy).toEqual(["shop"]);
    }

    const containerId = "container-1";
    const dockerEngine = await fake("docker", [
      rule(IMAGE_LIST_ARGS, { stdout: `${id}\n` }),
      rule(["image", "inspect", id], imageInspect(id, "base", [name])),
      rule(DOCKER_PS_ARGS, { stdout: `${containerId}\n` }),
      rule(["container", "inspect", "--format", DOCKER_INSPECT_FORMAT, containerId], {
        stdout: `sha256:${id} /shop\n`,
      }),
    ]);
    const dockerResult = await listManamurlImages(access(dockerEngine, "docker"));
    expect(dockerResult.kind).toBe("success");
    if (dockerResult.kind === "success") {
      expect(dockerResult.value[0]?.usedBy).toEqual(["shop"]);
    }
  });
});
