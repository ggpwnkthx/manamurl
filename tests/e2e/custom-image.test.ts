import { afterAll, beforeAll, expect, test } from "bun:test";
import { removeObject } from "../../src/controller/engine-results/end-object";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import { inspectObject, type ObjectData } from "../../src/controller/engine-results/objects";
import {
  customImageReference,
  getCustomImage,
  requestCustomImage,
} from "../../src/controller/images/custom-image";
import { assertNever } from "../../src/shared/bug";
import type { Outcome } from "../../src/shared/outcome";
import {
  type ContainerRegistry,
  startContainerRegistry,
} from "../../src/testing/container-registry";
import { forEachTarget } from "../../src/testing/e2e-target";
import { TestClock } from "../../src/testing/test-clock";

function repoDigests(data: ObjectData): string[] {
  const raw = data.raw;
  if (typeof raw !== "object" || raw === null || !("RepoDigests" in raw)) {
    return [];
  }
  const values = raw.RepoDigests;
  if (!Array.isArray(values)) {
    return [];
  }
  return values.filter((value): value is string => typeof value === "string");
}

function requireSuccess<T, R extends string>(result: Outcome<T, R>, what: string): T {
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
      throw new Error(`${what} failed with ${result.reason}: ${result.message}`);
    case "unknown":
      throw new Error(`${what} is unknown with ${result.cause}: ${result.message}`);
    default:
      return assertNever(result);
  }
}

function engineWithEnvironment(
  engine: EngineAccess,
  extra: Readonly<Record<string, string>>,
): EngineAccess {
  const env = { ...(engine.route.env ?? {}), ...extra };
  switch (engine.route.kind) {
    case "local":
      return { ...engine, route: { kind: "local", env } };
    case "shell":
      return {
        ...engine,
        route: { kind: "shell", prefix: engine.route.prefix, env },
      };
    case "ssh":
      return { ...engine, route: { ...engine.route, env } };
    default:
      return assertNever(engine.route);
  }
}

forEachTarget("custom image", (target) => {
  let engine: EngineAccess | undefined;
  let registry: ContainerRegistry | undefined;
  const pulled = new Set<string>();

  const currentEngine = (): EngineAccess => {
    if (engine === undefined) {
      throw new Error("the test engine is not opened");
    }
    return engine;
  };
  const currentRegistry = (): ContainerRegistry => {
    if (registry === undefined) {
      throw new Error("the test registry is not started");
    }
    return registry;
  };

  beforeAll(async () => {
    registry = await startContainerRegistry();
    engine = engineWithEnvironment(target.engine, registry.engineEnvironment());
  });

  afterAll(async () => {
    const current = engine;
    if (current !== undefined) {
      for (const name of pulled) {
        await removeObject(current, { kind: "image", name });
      }
    }
    const started = registry;
    if (started !== undefined) {
      await started.stop();
    }
  });

  test("IMG-14 IMG-46: new contents come only on request", async () => {
    const access = currentEngine();
    const containerRegistry = currentRegistry();
    const repositoryName = `tools-${target.runId}`;
    const repository = `${containerRegistry.address}/${repositoryName}`;
    const imageName = `${repository}:1`;
    containerRegistry.push(repositoryName, "1", { "hello.txt": "first" });
    const clock = new TestClock(1000);
    const first = requireSuccess(
      await requestCustomImage(access, imageName, clock),
      "the first custom image request",
    );
    pulled.add(imageName);
    pulled.add(customImageReference(first));

    containerRegistry.push(repositoryName, "1", { "hello.txt": "second" });
    requireSuccess(
      await removeObject(access, { kind: "image", name: imageName }),
      "the image removal",
    );
    requireSuccess(
      await removeObject(access, {
        kind: "image",
        name: customImageReference(first),
      }),
      "the stored digest removal",
    );

    const stored = requireSuccess(
      await getCustomImage(access, first, {}),
      "the stored digest download",
    );
    expect(repoDigests(stored)).toContain(`${repository}@${first.digest}`);

    clock.advance(1000);
    const second = requireSuccess(
      await requestCustomImage(access, imageName, clock),
      "the second custom image request",
    );
    pulled.add(customImageReference(second));
    const inspected = requireSuccess(
      await inspectObject(access, { kind: "image", name: imageName }),
      "the image inspection",
    );
    expect(inspected.found).toBe(true);
    if (inspected.found) {
      expect(repoDigests(inspected.item)).toContain(`${repository}@${second.digest}`);
    }
    expect(second.digest).not.toBe(first.digest);
    expect(second.at).toBeGreaterThan(first.at);
  });

  test("IMG-47: a digest that the registry does not have stops the work", async () => {
    const access = currentEngine();
    const containerRegistry = currentRegistry();
    const repositoryName = `broken-${target.runId}`;
    const imageName = `${containerRegistry.address}/${repositoryName}:1`;
    containerRegistry.push(repositoryName, "1", { "hello.txt": "gone" });
    const first = requireSuccess(
      await requestCustomImage(access, imageName, new TestClock(2000)),
      "the custom image request",
    );
    pulled.add(imageName);
    pulled.add(customImageReference(first));
    requireSuccess(
      await removeObject(access, { kind: "image", name: imageName }),
      "the image removal",
    );
    requireSuccess(
      await removeObject(access, {
        kind: "image",
        name: customImageReference(first),
      }),
      "the stored digest removal",
    );
    containerRegistry.remove(repositoryName, first.digest);

    const result = await getCustomImage(access, first, {});
    expect(result.kind).not.toBe("success");
    if (result.kind !== "success") {
      expect((result.externalText ?? "").trim().length).toBeGreaterThan(0);
    }
    const inspected = requireSuccess(
      await inspectObject(access, { kind: "image", name: imageName }),
      "the image inspection",
    );
    expect(inspected.found).toBe(false);
  });
});
