import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { systemClock } from "../../shared/clock";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import type { ImageDefinition } from "./build";
import { createImageBuilder } from "./image-builder";
import { imageName } from "./image-name";

const encoder = new TextEncoder();

function accessFor(engine: FakeEngine): EngineAccess {
  return {
    kind: "podman",
    program: engine.program,
    route: { kind: "local" },
    clock: new TestClock(0),
  };
}

function definition(): ImageDefinition {
  return {
    type: "helper",
    files: [{ path: "Dockerfile", mode: 0o644, contents: encoder.encode("FROM scratch\n") }],
    args: { FROM_IMAGE: "x" },
    labels: {},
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

function absentAnswer(): { stderr: string; exitCode: number } {
  return { stderr: "Error: x: image not known", exitCode: 125 };
}

function isErrno(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function processHasDirectory(directory: string): boolean {
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) {
      continue;
    }
    let cmdline: string;
    try {
      cmdline = readFileSync(`/proc/${entry}/cmdline`, "utf8");
    } catch (error) {
      if (isErrno(error, "ENOENT") || isErrno(error, "ESRCH") || isErrno(error, "EACCES")) {
        continue;
      }
      throw error;
    }
    if (cmdline.includes(directory)) {
      return true;
    }
  }
  return false;
}

async function waitFor(check: () => boolean, timeoutMs: number): Promise<void> {
  const start = systemClock.now();
  while (!check()) {
    if (systemClock.now() - start > timeoutMs) {
      throw new Error("condition did not become true in time");
    }
    // Real time: the fake engine is a child process and cannot use the test clock.
    await Bun.sleep(10);
  }
}

test("IMG-21: an image that is on the host needs no build", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const imageDefinition = definition();
    const name = imageName(imageDefinition);
    engine.setRules([
      {
        match: ["image", "inspect", name],
        answer: { stdout: imageFixture(name), exitCode: 0 },
      },
    ]);
    const builder = createImageBuilder();
    const result = await builder.ensure({
      hostId: "host-a",
      engine: accessFor(engine),
      definition: imageDefinition,
    });
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value.name).toBe(name);
      expect(result.value.id).toBe("sha256:image-id");
      expect(result.value.built).toBe(false);
    }
    const calls = engine.calls();
    expect(calls.some((call) => call.argv[0] === "build")).toBe(false);
  } finally {
    engine.remove();
  }
});

test("IMG-23: two requests give one build", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const imageDefinition = definition();
    const name = imageName(imageDefinition);
    engine.setRules([
      { match: ["image", "inspect", name], times: 1, answer: absentAnswer() },
      { match: ["build"], answer: { stdout: "", exitCode: 0 } },
      {
        match: ["image", "inspect", name],
        answer: { stdout: imageFixture(name), exitCode: 0 },
      },
    ]);
    const builder = createImageBuilder();
    const first = builder.ensure({
      hostId: "host-a",
      engine: accessFor(engine),
      definition: imageDefinition,
    });
    const second = builder.ensure({
      hostId: "host-a",
      engine: accessFor(engine),
      definition: imageDefinition,
    });
    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult.kind).toBe("success");
    expect(secondResult.kind).toBe("success");
    if (firstResult.kind === "success" && secondResult.kind === "success") {
      expect(firstResult.value.id).toBe(secondResult.value.id);
      expect(firstResult.value.built).toBe(true);
      expect(secondResult.value.built).toBe(true);
    }
    const calls = engine.calls();
    expect(calls.filter((call) => call.argv[0] === "build").length).toBe(1);
  } finally {
    engine.remove();
  }
});

test("IMG-24: the build continues for the second request", async () => {
  const engine = await makeFakeEngine("podman");
  const firstSignal = new AbortController();
  const secondSignal = new AbortController();
  try {
    const imageDefinition = definition();
    const name = imageName(imageDefinition);
    engine.setRules([
      { match: ["image", "inspect", name], answer: absentAnswer() },
      { match: ["build"], answer: { hang: true } },
    ]);
    const builder = createImageBuilder();
    const first = builder.ensure({
      hostId: "host-a",
      engine: accessFor(engine),
      definition: imageDefinition,
      signal: firstSignal.signal,
    });
    let secondSettled = false;
    const second = builder
      .ensure({
        hostId: "host-a",
        engine: accessFor(engine),
        definition: imageDefinition,
        signal: secondSignal.signal,
      })
      .then((result) => {
        secondSettled = true;
        return result;
      });
    await waitFor(() => engine.calls().some((call) => call.argv[0] === "build"), 3000);
    firstSignal.abort();
    const firstResult = await first;
    expect(firstResult.kind).toBe("unknown");
    if (firstResult.kind === "unknown") {
      expect(firstResult.cause).toBe("interrupted");
    }
    // Real time: the card asks that the second promise stays open for 200 ms.
    await Bun.sleep(200);
    expect(secondSettled).toBe(false);

    secondSignal.abort();
    const secondResult = await second;
    expect(secondResult.kind).toBe("unknown");
    if (secondResult.kind === "unknown") {
      expect(secondResult.cause).toBe("interrupted");
    }
  } finally {
    firstSignal.abort();
    secondSignal.abort();
    engine.remove();
  }
});

test("IMG-23: the last request that ends also ends the build", async () => {
  const engine = await makeFakeEngine("podman");
  const firstSignal = new AbortController();
  const secondSignal = new AbortController();
  try {
    const imageDefinition = definition();
    const name = imageName(imageDefinition);
    engine.setRules([
      { match: ["image", "inspect", name], answer: absentAnswer() },
      { match: ["build"], answer: { hang: true } },
    ]);
    const builder = createImageBuilder();
    const first = builder.ensure({
      hostId: "host-a",
      engine: accessFor(engine),
      definition: imageDefinition,
      signal: firstSignal.signal,
    });
    const second = builder.ensure({
      hostId: "host-a",
      engine: accessFor(engine),
      definition: imageDefinition,
      signal: secondSignal.signal,
    });
    await waitFor(() => engine.calls().some((call) => call.argv[0] === "build"), 3000);
    firstSignal.abort();
    secondSignal.abort();
    await first;
    await second;
    const directory = dirname(engine.program);
    // Real time: the card asks that the child process ends within 3000 ms.
    await waitFor(() => !processHasDirectory(directory), 3000);
    expect(processHasDirectory(directory)).toBe(false);
  } finally {
    firstSignal.abort();
    secondSignal.abort();
    engine.remove();
  }
});

test("IMG-40 IMG-41: a failed build gives type, cause and lines", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const imageDefinition: ImageDefinition = { ...definition(), type: "base" };
    const name = imageName(imageDefinition);
    const outputLines = Array.from({ length: 50 }, (_, index) => `line ${index + 1}`);
    outputLines[49] = "write /x: no space left on device";
    engine.setRules([
      { match: ["image", "inspect", name], answer: absentAnswer() },
      {
        match: ["build"],
        answer: { stdout: `${outputLines.join("\n")}\n`, exitCode: 1 },
      },
    ]);
    const builder = createImageBuilder();
    const result = await builder.ensure({
      hostId: "host-a",
      engine: accessFor(engine),
      definition: imageDefinition,
    });
    expect(result.kind).not.toBe("success");
    expect(result.build?.type).toBe("base");
    expect(result.build?.cause).toBe("no_space");
    expect(result.build?.lines).toHaveLength(40);
  } finally {
    engine.remove();
  }
});

test("IMG-43: a new request after a failed build starts a new build", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const imageDefinition = definition();
    const name = imageName(imageDefinition);
    engine.setRules([
      { match: ["image", "inspect", name], times: 1, answer: absentAnswer() },
      {
        match: ["build"],
        times: 1,
        answer: { stderr: "invalid reference format", exitCode: 125 },
      },
      { match: ["image", "inspect", name], times: 1, answer: absentAnswer() },
      { match: ["build"], answer: { stdout: "", exitCode: 0 } },
      {
        match: ["image", "inspect", name],
        answer: { stdout: imageFixture(name), exitCode: 0 },
      },
    ]);
    const builder = createImageBuilder();
    const first = await builder.ensure({
      hostId: "host-a",
      engine: accessFor(engine),
      definition: imageDefinition,
    });
    expect(first.kind).toBe("failure");
    const second = await builder.ensure({
      hostId: "host-a",
      engine: accessFor(engine),
      definition: imageDefinition,
    });
    expect(second.kind).toBe("success");
    if (second.kind === "success") {
      expect(second.value.built).toBe(true);
    }
    const calls = engine.calls();
    expect(calls.filter((call) => call.argv[0] === "build").length).toBe(2);
  } finally {
    engine.remove();
  }
});
