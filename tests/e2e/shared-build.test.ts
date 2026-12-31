import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import { makeWorkspaceRecord } from "../../src/controller/lifecycle/create-workspace";
import { startWorkspace } from "../../src/controller/lifecycle/start";
import { stopWorkspace } from "../../src/controller/lifecycle/stop";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { type Outcome, success } from "../../src/shared/outcome";
import { type WorkspaceRecord, workspaceKind } from "../../src/shared/records/projects";
import { failedStartKind } from "../../src/shared/records/runs";
import { type E2eLifecycle, openE2eLifecycle } from "../../src/testing/e2e-lifecycle";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";

const encoder = new TextEncoder();
const FIRST_BUILD_LIMIT_MS = 60000;
const BUILD_POLL_MS = 50;

type Scenario = {
  lifecycle: E2eLifecycle;
  firstId: string;
  secondId: string;
};

function buildTags(lifecycle: E2eLifecycle): string[] {
  const tags: string[] = [];
  for (const command of lifecycle.commands) {
    if (command[0] !== "build") {
      continue;
    }
    const index = command.indexOf("--tag");
    if (index === -1) {
      continue;
    }
    const tag = command[index + 1];
    if (tag !== undefined) {
      tags.push(tag);
    }
  }
  return tags;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, () => resolve());
  });
}

async function waitFor(condition: () => boolean, limitMs: number, what: string): Promise<void> {
  const deadline = systemClock.now() + limitMs;
  while (!condition()) {
    if (systemClock.now() > deadline) {
      throw new Error(`${what} did not happen in ${limitMs} ms`);
    }
    await wait(BUILD_POLL_MS);
  }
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

function recordOf(lifecycle: E2eLifecycle, workspaceId: string): WorkspaceRecord {
  const stored = lifecycle.deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    throw new Error(`the store has no workspace ${workspaceId}`);
  }
  return stored.item;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function withScenario(
  target: E2eTarget,
  body: (scenario: Scenario) => Promise<void>,
): Promise<void> {
  const made = await makeGitRepository({ "README.md": "Shared build test\n" });
  if (made.kind !== "success") {
    throw new Error(made.message);
  }
  const repositoryPath = made.value.path;
  const suffix = randomBytes(8).toString("hex");
  let lifecycle: E2eLifecycle | undefined;
  let testError: unknown;
  const cleanupFailures: string[] = [];

  try {
    const opened = await openE2eLifecycle(target, {
      change: (parts) => ({
        images: async (host) => {
          const product = await parts.images(host);
          if (product.kind !== "success") {
            return product;
          }
          return success({
            ...product.value,
            programs: [
              ...product.value.programs,
              {
                path: `/opt/manamurl/test-${suffix}`,
                mode: 0o644,
                contents: encoder.encode(`shared build ${suffix}\n`),
              },
            ],
          });
        },
      }),
    });
    lifecycle = opened;
    const projectId = await opened.addProject(repositoryPath);
    const first = requireSuccess(
      await makeWorkspaceRecord(opened.deps, {
        projectId,
        hostId: LOCAL_HOST_ID,
        name: "first",
        taskPrompt: "Start the first shared build workspace",
      }),
      "the first workspace record",
    );
    const second = requireSuccess(
      await makeWorkspaceRecord(opened.deps, {
        projectId,
        hostId: LOCAL_HOST_ID,
        name: "second",
        taskPrompt: "Start the second shared build workspace",
      }),
      "the second workspace record",
    );
    await body({
      lifecycle: opened,
      firstId: first.workspaceId,
      secondId: second.workspaceId,
    });
  } catch (error) {
    testError = error;
  }

  if (lifecycle !== undefined) {
    try {
      await lifecycle.close();
    } catch (error) {
      cleanupFailures.push(`close: ${messageOf(error)}`);
    }
  }
  const tags = lifecycle === undefined ? [] : buildTags(lifecycle);
  try {
    await target.cleanup();
  } catch (error) {
    cleanupFailures.push(`target: ${messageOf(error)}`);
  }
  for (const tag of new Set(tags)) {
    try {
      const removed = await removeObject(target.engine, { kind: "image", name: tag });
      if (removed.kind !== "success") {
        throw new Error(
          `${removed.kind === "failure" ? removed.reason : removed.cause} (${removed.message})`,
        );
      }
    } catch (error) {
      cleanupFailures.push(`image ${tag}: ${messageOf(error)}`);
    }
  }
  try {
    await rm(repositoryPath, { recursive: true, force: true });
  } catch (error) {
    cleanupFailures.push(`repository: ${messageOf(error)}`);
  }

  if (testError !== undefined) {
    throw testError;
  }
  if (cleanupFailures.length > 0) {
    throw new Error(`cleanup failed: ${cleanupFailures.join("; ")}`);
  }
}

forEachTarget("shared build", (target) => {
  test("IMG-23: two starts at the same time cause one build", async () => {
    await withScenario(target, async ({ lifecycle, firstId, secondId }) => {
      const firstStart = startWorkspace(lifecycle.deps, firstId, "first_start");
      const secondStart = startWorkspace(lifecycle.deps, secondId, "first_start");
      requireSuccess(await firstStart, "the first start");
      requireSuccess(await secondStart, "the second start");

      const first = recordOf(lifecycle, firstId);
      const second = recordOf(lifecycle, secondId);
      expect(first.state).toBe("running");
      expect(second.state).toBe("running");

      const tags = buildTags(lifecycle);
      expect(tags.length).toBeGreaterThan(0);
      expect(new Set(tags).size).toBe(tags.length);

      const firstImages = first.lifecycle?.images;
      const secondImages = second.lifecycle?.images;
      expect(firstImages).toBeDefined();
      expect(secondImages).toBeDefined();
      if (firstImages === undefined || secondImages === undefined) {
        throw new Error("a started workspace has no stored images");
      }
      expect(firstImages.workspace).toBe(secondImages.workspace);
    });
  });
});

forEachTarget("shared build stop", (target) => {
  test("IMG-24: a stop of one start does not end the build of the other", async () => {
    await withScenario(target, async ({ lifecycle, firstId, secondId }) => {
      const firstStart = startWorkspace(lifecycle.deps, firstId, "first_start");
      const secondStart = startWorkspace(lifecycle.deps, secondId, "first_start");
      await waitFor(
        () => buildTags(lifecycle).length > 0,
        FIRST_BUILD_LIMIT_MS,
        "the first build command",
      );
      const stopped = requireSuccess(
        await stopWorkspace(lifecycle.deps, firstId),
        "the stop of the first workspace",
      );
      expect(stopped.state).toBe("stopped");
      const second = requireSuccess(await secondStart, "the second start");
      expect(second.state).toBe("running");
      await firstStart;

      const first = recordOf(lifecycle, firstId);
      const secondRecord = recordOf(lifecycle, secondId);
      expect(first.state).toBe("stopped");
      expect(secondRecord.state).toBe("running");

      const tags = buildTags(lifecycle);
      expect(tags.length).toBeGreaterThan(0);
      expect(new Set(tags).size).toBe(tags.length);
      expect(lifecycle.deps.store.list(failedStartKind)).toHaveLength(0);
    });
  });
});
