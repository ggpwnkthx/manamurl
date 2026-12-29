import { describe, expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import type { ImageType } from "../../shared/image-type";
import { type FakeRule, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import type { EngineAccess } from "../engine-results/engine";
import type { ManamurlImage } from "./image-list";
import { type KeepRules, pruneImages, selectOldImages } from "./prune";

function imageName(type: ImageType, character: string): string {
  return `localhost/manamurl/${type}:${character.repeat(32)}`;
}

function makeImage(input: {
  id: string;
  names: string[];
  type: ImageType;
  harness?: string;
  version?: string;
  usedBy?: string[];
}): ManamurlImage {
  return {
    id: input.id,
    names: input.names,
    type: input.type,
    ...(input.harness === undefined ? {} : { harness: input.harness }),
    ...(input.version === undefined ? {} : { version: input.version }),
    usedBy: input.usedBy ?? [],
  };
}

function emptyKeep(): KeepRules {
  return {
    currentNames: new Set(),
    lastGood: new Map(),
    keptVersions: new Map(),
  };
}

function inspectRule(
  id: string,
  names: string[],
  type: ImageType,
  labels: Readonly<Record<string, string>> = {},
): FakeRule {
  return {
    match: ["image", "inspect", id],
    answer: {
      stdout: JSON.stringify([
        {
          Id: id,
          RepoTags: names,
          Config: {
            Labels: {
              "manamurl.image": type,
              ...labels,
            },
          },
        },
      ]),
    },
  };
}

function engineFor(program: string): EngineAccess {
  return {
    kind: "podman",
    program,
    route: { kind: "local" },
    clock: systemClock,
  };
}

describe("images prune", () => {
  test("IMG-34: only unused old images go away", () => {
    const currentName = imageName("workspace", "1");
    const usedName = imageName("workspace", "2");
    const lastGoodName = imageName("harness", "3");
    const keptVersionName = imageName("harness", "4");
    const oldBaseName = imageName("base", "5");
    const oldWorkspaceName = imageName("workspace", "6");

    const currentImage = makeImage({
      id: "id-current",
      names: [currentName],
      type: "workspace",
    });
    const usedImage = makeImage({
      id: "id-used",
      names: [usedName],
      type: "workspace",
      usedBy: ["a"],
    });
    const lastGoodImage = makeImage({
      id: "id-last-good",
      names: [lastGoodName],
      type: "harness",
      harness: "h",
      version: "1",
    });
    const keptVersionImage = makeImage({
      id: "id-kept-version",
      names: [keptVersionName],
      type: "harness",
      harness: "h",
      version: "2",
    });
    const oldBase = makeImage({
      id: "id-old-base",
      names: [oldBaseName],
      type: "base",
    });
    const oldWorkspace = makeImage({
      id: "id-old-workspace",
      names: [oldWorkspaceName],
      type: "workspace",
    });

    const keep: KeepRules = {
      currentNames: new Set([currentName]),
      lastGood: new Map([["h", lastGoodName]]),
      keptVersions: new Map([["h", ["2"]]]),
    };

    const result = selectOldImages(
      [currentImage, usedImage, lastGoodImage, keptVersionImage, oldBase, oldWorkspace],
      keep,
    );
    expect(result.map((image) => image.names[0])).toEqual([oldWorkspaceName, oldBaseName]);
  });

  test("IMG-36: the last good image stays", () => {
    const lastGoodName = imageName("harness", "1");
    const currentName = imageName("harness", "2");
    const versionOne = makeImage({
      id: "id-version-1",
      names: [lastGoodName],
      type: "harness",
      harness: "h",
      version: "1",
    });
    const versionTwo = makeImage({
      id: "id-version-2",
      names: [currentName],
      type: "harness",
      harness: "h",
      version: "2",
    });

    const keep: KeepRules = {
      currentNames: new Set([currentName]),
      lastGood: new Map([["h", lastGoodName]]),
      keptVersions: new Map(),
    };

    expect(selectOldImages([versionOne, versionTwo], keep)).toEqual([]);
  });

  test("IMG-35: no command has a force option", async () => {
    const fake = await makeFakeEngine("podman");
    try {
      const firstId = "1".repeat(64);
      const secondId = "2".repeat(64);
      const firstName = imageName("base", "a");
      const secondName = imageName("workspace", "b");
      fake.setRules([
        { match: ["images"], answer: { stdout: `${firstId}\n${secondId}\n` } },
        inspectRule(firstId, [firstName], "base"),
        inspectRule(secondId, [secondName], "workspace"),
        { match: ["ps"], answer: { stdout: "" } },
        { match: ["rmi"], answer: {} },
      ]);

      const result = await pruneImages(engineFor(fake.program), emptyKeep());
      expect(result.kind).toBe("success");

      const calls = fake.calls();
      const rmiCalls = calls.filter((call) => call.argv[0] === "rmi");
      expect(rmiCalls.length).toBe(2);
      for (const call of calls) {
        expect(call.argv).not.toContain("-f");
        expect(call.argv).not.toContain("--force");
      }
    } finally {
      fake.remove();
    }
  });

  test("IMG-34: a list that is not known removes nothing", async () => {
    const fake = await makeFakeEngine("podman");
    try {
      fake.setRules([{ match: ["images"], answer: { stderr: "xyz", exitCode: 125 } }]);

      const result = await pruneImages(engineFor(fake.program), emptyKeep());
      expect(result.kind).toBe("unknown");
      expect(fake.calls().some((call) => call.argv[0] === "rmi")).toBe(false);
    } finally {
      fake.remove();
    }
  });
});
