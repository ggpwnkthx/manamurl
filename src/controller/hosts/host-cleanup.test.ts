import { expect, test } from "bun:test";
import { CAUSE_TEXT } from "../../shared/outcome";
import {
  type FakeEngine,
  type FakeRule,
  makeFakeEngine,
} from "../../testing/fake-engine/fake-engine";
import type { EngineAccess } from "../engine-results/engine";
import { cleanHost } from "./host-cleanup";

const PROJECT_1 = "aaaaaaaaaa";
const PROJECT_2 = "bbbbbbbbbb";

const IMAGE_ID_1 = "1".repeat(64);
const IMAGE_ID_2 = "2".repeat(64);
const IMAGE_ID_3 = "3".repeat(64);
const IMAGE_NAME_1 = `localhost/manamurl/helper:${"a".repeat(32)}`;
const IMAGE_NAME_2 = `localhost/manamurl/helper:${"b".repeat(32)}`;
const IMAGE_NAME_3 = `localhost/manamurl/helper:${"c".repeat(32)}`;

function volumeList(names: readonly string[]): FakeRule {
  return {
    match: ["volume", "ls", "--quiet", "--filter", "label=manamurl.managed=1"],
    answer: { stdout: names.map((name) => `${name}\n`).join("") },
  };
}

function volumeInspect(name: string, project: string): FakeRule {
  return {
    match: ["volume", "inspect", name],
    answer: {
      stdout: JSON.stringify([
        {
          Name: name,
          Labels: { "manamurl.managed": "1", "manamurl.project": project },
        },
      ]),
    },
  };
}

function imageList(ids: readonly string[]): FakeRule {
  return {
    match: ["images", "--no-trunc", "--quiet", "--filter", "label=manamurl.image"],
    answer: { stdout: ids.map((id) => `${id}\n`).join("") },
  };
}

function imageInspect(id: string, name: string): FakeRule {
  return {
    match: ["image", "inspect", id],
    answer: {
      stdout: JSON.stringify([
        {
          Id: id,
          RepoTags: [name],
          Config: {
            Labels: {
              "manamurl.managed": "1",
              "manamurl.image": "helper",
            },
          },
        },
      ]),
    },
  };
}

function podmanUses(lines: readonly string[]): FakeRule {
  return {
    match: ["ps", "--all", "--no-trunc", "--format"],
    answer: { stdout: lines.map((line) => `${line}\n`).join("") },
  };
}

function noUses(): FakeRule {
  return podmanUses([]);
}

function removeVolumeRule(): FakeRule {
  return { match: ["volume", "rm"], answer: {} };
}

function removeImageRule(): FakeRule {
  return { match: ["rmi"], answer: {} };
}

async function withEngine(
  rules: FakeRule[],
  run: (engine: EngineAccess, fake: FakeEngine) => Promise<void>,
): Promise<void> {
  const fake = await makeFakeEngine("podman");
  try {
    fake.setRules(rules);
    const engine: EngineAccess = {
      kind: "podman",
      program: fake.program,
      route: { kind: "local" },
      clock: { now: () => 0, after: () => () => {} },
    };
    await run(engine, fake);
  } finally {
    fake.remove();
  }
}

test("HST-58: the images and the repository volumes go away", async () => {
  const volume1 = `manamurl-repo-${PROJECT_1}`;
  const volume2 = `manamurl-repo-${PROJECT_2}`;
  await withEngine(
    [
      volumeList([volume1, volume2]),
      volumeInspect(volume1, PROJECT_1),
      volumeInspect(volume2, PROJECT_2),
      removeVolumeRule(),
      imageList([IMAGE_ID_1, IMAGE_ID_2, IMAGE_ID_3]),
      imageInspect(IMAGE_ID_1, IMAGE_NAME_1),
      imageInspect(IMAGE_ID_2, IMAGE_NAME_2),
      imageInspect(IMAGE_ID_3, IMAGE_NAME_3),
      noUses(),
      removeImageRule(),
    ],
    async (engine, fake) => {
      const result = await cleanHost(engine, new Set([PROJECT_1, PROJECT_2]));
      const calls = fake.calls();
      expect(
        calls.filter((call) => call.argv[0] === "volume" && call.argv[1] === "rm"),
      ).toHaveLength(2);
      expect(calls.filter((call) => call.argv[0] === "rmi")).toHaveLength(3);
      expect(result).toHaveLength(5);
      expect(result.every((entry) => entry.result === "removed")).toBe(true);
    },
  );
});

test("HST-59: a volume of an unknown project stays", async () => {
  const unknownVolume = "manamurl-repo-ffffffffff";
  const wrongLabelVolume = `manamurl-repo-${PROJECT_1}`;
  await withEngine(
    [
      volumeList([unknownVolume, wrongLabelVolume]),
      volumeInspect(unknownVolume, "ffffffffff"),
      volumeInspect(wrongLabelVolume, PROJECT_2),
      imageList([]),
      noUses(),
    ],
    async (engine, fake) => {
      const result = await cleanHost(engine, new Set([PROJECT_1]));
      const calls = fake.calls();
      expect(
        calls.filter((call) => call.argv[0] === "volume" && call.argv[1] === "rm"),
      ).toHaveLength(0);
      expect(result).toEqual([]);
    },
  );
});

test("HST-59: an image that a container uses stays", async () => {
  await withEngine(
    [
      volumeList([]),
      imageList([IMAGE_ID_1]),
      imageInspect(IMAGE_ID_1, IMAGE_NAME_1),
      podmanUses([`${IMAGE_ID_1} some-container`]),
    ],
    async (engine, fake) => {
      const result = await cleanHost(engine, new Set([PROJECT_1]));
      expect(result).toHaveLength(1);
      const entry = result[0];
      expect(entry?.object).toBe(IMAGE_NAME_1);
      expect(entry?.kind).toBe("image");
      expect(entry?.result).toBe("stays");
      expect(entry?.cause).toBe("a container uses it");
      for (const call of fake.calls()) {
        expect(call.argv).not.toContain("rmi");
        expect(call.argv).not.toContain("-f");
        expect(call.argv).not.toContain("--force");
      }
    },
  );
});

test("HST-58: a list without an answer is told", async () => {
  await withEngine(
    [
      {
        match: ["volume", "ls", "--quiet", "--filter", "label=manamurl.managed=1"],
        answer: {
          stderr: "Cannot connect to the Docker daemon",
          exitCode: 1,
        },
      },
      imageList([IMAGE_ID_1]),
      imageInspect(IMAGE_ID_1, IMAGE_NAME_1),
      noUses(),
      removeImageRule(),
    ],
    async (engine, fake) => {
      const result = await cleanHost(engine, new Set([PROJECT_1]));
      const listEntry = result.find((entry) => entry.object === "repository volumes");
      expect(listEntry).toBeDefined();
      expect(listEntry?.kind).toBe("volume");
      expect(listEntry?.result).toBe("stays");
      expect(listEntry?.cause ?? "").toContain(CAUSE_TEXT.no_engine_service);
      expect(
        result.some((entry) => entry.object === IMAGE_NAME_1 && entry.result === "removed"),
      ).toBe(true);
      expect(fake.calls().filter((call) => call.argv[0] === "rmi")).toHaveLength(1);
    },
  );
});
