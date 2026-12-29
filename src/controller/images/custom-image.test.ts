import { expect, test } from "bun:test";
import { customImageLine, type StoredCustomImage } from "../../shared/custom-image";
import { makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import type { BuildSettings } from "./base-image";
import { customImageReference, getCustomImage, requestCustomImage } from "./custom-image";
import { imageName } from "./image-name";
import { workspaceImageDefinition } from "./workspace-image";

const SETTINGS: BuildSettings = {
  osImage: "docker.io/library/ubuntu:24.04",
  registry: "https://registry.npmjs.org",
  certificates: [],
  processor: "x86_64",
};

test("IMG-12: the digest is a build input", () => {
  const first = customImageReference({
    name: "docker.io/a/b:1",
    digest: `sha256:${"1".repeat(64)}`,
    at: 0,
  });
  const second = customImageReference({
    name: "docker.io/a/b:1",
    digest: `sha256:${"2".repeat(64)}`,
    at: 0,
  });
  const firstDefinition = workspaceImageDefinition(first, [], SETTINGS);
  const secondDefinition = workspaceImageDefinition(second, [], SETTINGS);
  expect(imageName(firstDefinition)).not.toBe(imageName(secondDefinition));
});

test("IMG-13: the digest and its time are shown", () => {
  expect(customImageLine({ name: "docker.io/a/b:1", digest: "sha256:0", at: 0 })).toBe(
    "docker.io/a/b:1 sha256:0 (from 1970-01-01T00:00:00.000Z)",
  );
});

test("IMG-13: the digest of the index is stored", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    const name = "docker.io/a/b:1";
    const repository = "docker.io/a/b";
    const rawDigest = `sha256:${"1".repeat(64)}`;
    const indexDigest = `sha256:${"2".repeat(64)}`;
    fake.setRules([
      { match: ["pull", name], answer: { exitCode: 0, stdout: "pulled\n" } },
      {
        match: ["image", "inspect", name],
        answer: {
          stdout: JSON.stringify([
            {
              Id: "sha256:abc",
              Name: name,
              Config: { Labels: {} },
              Digest: rawDigest,
              RepoDigests: [`${repository}@${rawDigest}`, `${repository}@${indexDigest}`],
            },
          ]),
        },
      },
    ]);
    const clock = new TestClock(123456);
    const engine: EngineAccess = {
      kind: "podman",
      program: fake.program,
      route: { kind: "local" },
      clock,
    };
    const result = await requestCustomImage(engine, name, clock);
    expect(result).toEqual({
      kind: "success",
      value: { name, digest: indexDigest, at: 123456 },
    });
  } finally {
    fake.remove();
  }
});

test("IMG-46: a host without the image gets the stored digest", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    const name = "127.0.0.1:5000/tools:1";
    const digest = `sha256:${"a".repeat(64)}`;
    const reference = `127.0.0.1:5000/tools@${digest}`;
    const image: StoredCustomImage = { name, digest, at: 0 };
    fake.setRules([
      {
        match: ["image", "inspect", reference],
        times: 1,
        answer: { exitCode: 1, stderr: "Error: no such image" },
      },
      { match: ["pull", reference], answer: { exitCode: 0 } },
      {
        match: ["image", "inspect", reference],
        answer: {
          stdout: JSON.stringify([{ Id: "sha256:abc", Name: reference }]),
        },
      },
    ]);
    const clock = new TestClock(0);
    const engine: EngineAccess = {
      kind: "podman",
      program: fake.program,
      route: { kind: "local" },
      clock,
    };
    const result = await getCustomImage(engine, image, {});
    expect(result.kind).toBe("success");
    const calls = fake.calls();
    expect(
      calls.some(
        (call) => call.argv.length === 2 && call.argv[0] === "pull" && call.argv[1] === reference,
      ),
    ).toBe(true);
    expect(
      calls.every((call) => call.argv.every((argument) => !argument.endsWith("tools:1"))),
    ).toBe(true);
  } finally {
    fake.remove();
  }
});
