import { expect, test } from "bun:test";
import { Bug } from "../../shared/bug";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import { buildImage, type ImageDefinition } from "./build";

const encoder = new TextEncoder();

function accessFor(engine: FakeEngine): EngineAccess {
  return {
    kind: "podman",
    program: engine.program,
    route: { kind: "local" },
    clock: new TestClock(0),
  };
}

function imageFixture(name: string): string {
  return JSON.stringify([
    {
      Id: "sha256:image-id",
      RepoTags: [name],
      Config: {
        Labels: {
          "manamurl.managed": "1",
          "manamurl.image": "helper",
        },
      },
    },
  ]);
}

async function buildHelper(engine: FakeEngine, name: string): Promise<void> {
  engine.setRules([
    {
      match: ["image", "inspect", name],
      times: 1,
      answer: { stderr: "Error: x: image not known", exitCode: 125 },
    },
    { match: ["build"], answer: { stdout: "", exitCode: 0 } },
    {
      match: ["image", "inspect", name],
      answer: { stdout: imageFixture(name), exitCode: 0 },
    },
  ]);
  const definition: ImageDefinition = {
    type: "helper",
    files: [{ path: "Dockerfile", mode: 0o644, contents: encoder.encode("FROM scratch\n") }],
    args: { FROM_IMAGE: "x" },
    labels: {},
  };
  const result = await buildImage(accessFor(engine), name, definition, {});
  expect(result.kind).toBe("success");
}

test("IMG-22: a build goes to the engine of the host as one command", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const name = "localhost/manamurl/helper:test";
    await buildHelper(engine, name);

    const calls = engine.calls();
    expect(calls.map((call) => call.argv[0])).toEqual(["image", "build", "image"]);
    expect(calls[0]?.argv).toEqual(["image", "inspect", name]);
    expect(calls[2]?.argv).toEqual(["image", "inspect", name]);

    const buildArgs = calls[1]?.argv ?? [];
    expect(buildArgs).toEqual([
      "build",
      "--tag",
      name,
      "--label",
      "manamurl.managed=1",
      "--label",
      "manamurl.image=helper",
      "--build-arg",
      "FROM_IMAGE=x",
      "-",
    ]);
    expect(buildArgs.at(-1)).toBe("-");

    const labelValues = buildArgs.filter((_value, index) => buildArgs[index - 1] === "--label");
    expect(labelValues).toContain("manamurl.managed=1");
    expect(labelValues).toContain("manamurl.image=helper");
    const buildArgValues = buildArgs.filter(
      (_value, index) => buildArgs[index - 1] === "--build-arg",
    );
    expect(buildArgValues).toContain("FROM_IMAGE=x");

    const input = Buffer.from(calls[1]?.stdin ?? "", "base64").toString("latin1");
    expect(input).toContain("Dockerfile");
    expect(input).toContain("ustar");
  } finally {
    engine.remove();
  }
});

test("IMG-22: no command gets or sends a Manamurl image", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    await buildHelper(engine, "localhost/manamurl/helper:test");
    for (const call of engine.calls()) {
      expect(call.argv).not.toContain("pull");
      expect(call.argv).not.toContain("push");
    }
  } finally {
    engine.remove();
  }
});

test("IMG-6: a definition with the name of a secret is refused", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const definition: ImageDefinition = {
      type: "helper",
      files: [{ path: "Dockerfile", mode: 0o644, contents: encoder.encode("FROM scratch\n") }],
      args: {},
      labels: {},
    };
    const withSecretArg: ImageDefinition = {
      ...definition,
      args: { NPM_TOKEN: "not-a-real-value" },
    };
    const argError = await buildImage(
      accessFor(engine),
      "localhost/manamurl/helper:test",
      withSecretArg,
      {},
    ).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(argError).toBeInstanceOf(Bug);

    const withSecretLabel: ImageDefinition = {
      ...definition,
      labels: { "my.password": "not-a-real-value" },
    };
    const labelError = await buildImage(
      accessFor(engine),
      "localhost/manamurl/helper:test",
      withSecretLabel,
      {},
    ).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect(labelError).toBeInstanceOf(Bug);
    expect(engine.calls()).toEqual([]);
  } finally {
    engine.remove();
  }
});
