import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import { failure, success } from "../../shared/outcome";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { makeGitRepository } from "../../testing/git-repository";
import { testProjectDeps } from "../../testing/project-deps";
import { TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import {
  createProjectService,
  type ProjectService,
  type ProjectServiceDeps,
} from "./project-service";

type ImageBench = {
  readonly deps: ProjectServiceDeps;
  readonly service: ProjectService;
  readonly engine: FakeEngine;
  readonly clock: TestClock;
};

async function withImageBench(run: (bench: ImageBench) => Promise<void>): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), "manamurl-project-image-home-"));
  const clock = new TestClock(1_000_000);
  const engine = await makeFakeEngine("podman");
  const engineAccess: EngineAccess = {
    kind: "podman",
    program: engine.program,
    route: { kind: "local" },
    clock,
  };
  const deps = await testProjectDeps(home, {
    clock,
    engineOf: (hostId) =>
      hostId === "local"
        ? success(engineAccess)
        : failure("host_not_online", "The host is not online."),
  });
  const service = createProjectService(deps);
  try {
    await run({ deps, service, engine, clock });
  } finally {
    engine.remove();
    await rm(home, { recursive: true, force: true });
  }
}

async function addProject(bench: ImageBench): Promise<string> {
  const repo = await makeGitRepository({ "README.md": "shop\n" });
  if (repo.kind !== "success") {
    throw new Bug(`repository was not made: ${repo.message}`);
  }
  try {
    const added = await bench.service.add({ kind: "person" }, { source: repo.value.path });
    expect(added.kind).toBe("success");
    if (added.kind !== "success") {
      throw new Bug("the project was not added");
    }
    return added.value.id;
  } finally {
    await rm(repo.value.path, { recursive: true, force: true });
  }
}

function imageInspectAnswer(digest: string): string {
  return JSON.stringify([
    {
      Id: "img-1",
      Digest: digest,
      RepoDigests: [`docker.io/a/b@${digest}`],
    },
  ]);
}

function digestOf(digit: string): string {
  return `sha256:${digit.repeat(64)}`;
}

test("IMG-14: the update request of a person changes the digest", async () => {
  await withImageBench(async (bench) => {
    const firstDigest = digestOf("1");
    const secondDigest = digestOf("2");
    bench.engine.setRules([
      { match: ["pull"], answer: { exitCode: 0 } },
      {
        match: ["image", "inspect"],
        answer: { exitCode: 0, stdout: imageInspectAnswer(firstDigest) },
      },
    ]);
    const id = await addProject(bench);

    const setResult = await bench.service.set({ kind: "person" }, id, {
      image: "docker.io/a/b:1",
    });
    expect(setResult.kind).toBe("success");
    if (setResult.kind !== "success") {
      return;
    }
    expect(setResult.value.settings.image).toBe("docker.io/a/b:1");
    expect(setResult.value.imageDigest).toBe(firstDigest);
    expect(setResult.value.imageDigestAt).toBe(bench.clock.now());

    bench.clock.advance(1000);
    bench.engine.setRules([
      { match: ["pull"], answer: { exitCode: 0 } },
      {
        match: ["image", "inspect"],
        answer: { exitCode: 0, stdout: imageInspectAnswer(secondDigest) },
      },
    ]);
    const updated = await bench.service.updateImage({ kind: "person" }, id);
    expect(updated.kind).toBe("success");
    if (updated.kind !== "success") {
      return;
    }
    expect(updated.value.imageDigest).toBe(secondDigest);
    expect(Number(updated.value.imageDigestAt) - Number(setResult.value.imageDigestAt)).toBe(1000);
  });
});

test("IMG-14: an image that is not available changes nothing", async () => {
  await withImageBench(async (bench) => {
    bench.engine.setRules([
      {
        match: ["pull"],
        answer: { exitCode: 125, stderr: "invalid reference format" },
      },
    ]);
    const id = await addProject(bench);

    const result = await bench.service.set({ kind: "person" }, id, {
      image: "x:1",
      memoryMb: 2048,
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.externalText ?? "").toContain("invalid reference format");
    }
    const after = bench.deps.records.get(id);
    expect(after.found).toBe(true);
    if (after.found) {
      expect("image" in after.item.settings).toBe(false);
      expect("memoryMb" in after.item.settings).toBe(false);
    }
  });
});

test("IMG-14: an empty value removes the image", async () => {
  await withImageBench(async (bench) => {
    const digest = digestOf("1");
    bench.engine.setRules([
      { match: ["pull"], answer: { exitCode: 0 } },
      {
        match: ["image", "inspect"],
        answer: { exitCode: 0, stdout: imageInspectAnswer(digest) },
      },
    ]);
    const id = await addProject(bench);
    const setImage = await bench.service.set({ kind: "person" }, id, {
      image: "docker.io/a/b:1",
    });
    expect(setImage.kind).toBe("success");

    const removed = await bench.service.set({ kind: "person" }, id, { image: "" });
    expect(removed.kind).toBe("success");
    const after = bench.deps.records.get(id);
    expect(after.found).toBe(true);
    if (after.found) {
      expect("image" in after.item.settings).toBe(false);
      expect(after.item.imageDigest).toBeUndefined();
      expect(after.item.imageDigestAt).toBeUndefined();
    }

    const updated = await bench.service.updateImage({ kind: "person" }, id);
    expect(updated.kind).toBe("failure");
    if (updated.kind === "failure") {
      expect(updated.reason).toBe("no_custom_image");
      expect(updated.message).toBe("The project has no custom image.");
    }
  });
});
