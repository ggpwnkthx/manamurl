import { afterAll, beforeAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import type { HostEngine, ProgramResult } from "../../src/controller/containers/host-engine";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { removeObject } from "../../src/controller/engine-results/end-object";
import { type EngineAccess, readEngine } from "../../src/controller/engine-results/engine";
import { inspectObject } from "../../src/controller/engine-results/objects";
import { LOCAL_HOST_ID } from "../../src/controller/hosts/host-records";
import { createWorkspace } from "../../src/controller/lifecycle/create-workspace";
import { requestRead } from "../../src/controller/transport/workspace-link";
import { assertNever, Bug } from "../../src/shared/bug";
import type { StoredCustomImage } from "../../src/shared/custom-image";
import { success } from "../../src/shared/outcome";
import { workspaceKind } from "../../src/shared/records/projects";
import {
  type ContainerRegistry,
  startContainerRegistry,
} from "../../src/testing/container-registry";
import { type E2eLifecycle, openE2eLifecycle } from "../../src/testing/e2e-lifecycle";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeGitRepository } from "../../src/testing/git-repository";
import { OLD_OS_IMAGE } from "../../src/testing/old-system";

const decoder = new TextDecoder();

function digestPrefix(digest: string): string {
  const value = digest.startsWith("sha256:") ? digest.slice("sha256:".length) : digest;
  return value.slice(0, 12);
}

async function listImageNames(engine: EngineAccess): Promise<Set<string>> {
  const result = await readEngine(engine, {
    args: ["images", "--format", "{{.Repository}}:{{.Tag}}"],
  });
  switch (result.kind) {
    case "success": {
      if (!result.value.found) {
        return new Set();
      }
      return new Set(
        decoder
          .decode(result.value.item.stdout)
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0),
      );
    }
    case "failure":
      throw new Bug(`the engine could not list images: ${result.reason}: ${result.message}`);
    case "unknown":
      throw new Bug(`the engine did not answer the image list: ${result.cause}: ${result.message}`);
    default:
      return assertNever(result);
  }
}

function madeImageNames(commands: readonly string[][]): string[] {
  const names = new Set<string>();
  for (const command of commands) {
    if (command[0] === "build") {
      const index = command.indexOf("--tag");
      const name = index === -1 ? undefined : command[index + 1];
      if (name !== undefined) {
        names.add(name);
      }
    } else if (command[0] === "pull") {
      const name = command[1];
      if (name !== undefined) {
        names.add(name);
      }
    }
  }
  return [...names];
}

async function runInMain(
  engine: HostEngine,
  workspaceId: string,
  argv: readonly string[],
): Promise<ProgramResult> {
  const result = await engine.run(["exec", workspaceNames(workspaceId).main, ...argv]);
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
      throw new Bug(`the command ${argv.join(" ")} failed: ${result.reason}: ${result.message}`);
    case "unknown":
      throw new Bug(`the command ${argv.join(" ")} is unknown: ${result.cause}: ${result.message}`);
    default:
      return assertNever(result);
  }
}

forEachTarget("custom start", (target) => {
  let registry: ContainerRegistry | undefined;
  let lifecycle: E2eLifecycle | undefined;
  let repositoryPath: string | undefined;
  let projectId: string | undefined;
  let beforeImages = new Set<string>();

  const requireLifecycle = (): E2eLifecycle => {
    if (lifecycle === undefined) {
      throw new Bug("the lifecycle is not open");
    }
    return lifecycle;
  };

  const requireRegistry = (): ContainerRegistry => {
    if (registry === undefined) {
      throw new Bug("the registry is not started");
    }
    return registry;
  };

  const requireProjectId = (): string => {
    if (projectId === undefined) {
      throw new Bug("the project is not added");
    }
    return projectId;
  };

  async function setProjectImage(image: StoredCustomImage): Promise<void> {
    const current = requireLifecycle();
    const id = requireProjectId();
    const updated = await current.parts.projects.update(id, (old) =>
      success({
        ...old,
        settings: { ...old.settings, image: image.name },
        imageDigest: image.digest,
        imageDigestAt: image.at,
      }),
    );
    if (updated.kind !== "success") {
      throw new Bug(`the image of the project was not saved: ${updated.message}`);
    }
  }

  beforeAll(async () => {
    registry = await startContainerRegistry();
    const made = await makeGitRepository({ "README.md": "Custom start test\n" });
    if (made.kind !== "success") {
      throw new Bug(`the test repository was not made: ${made.message}`);
    }
    repositoryPath = made.value.path;
    beforeImages = await listImageNames(target.engine);
    lifecycle = await openE2eLifecycle(target, {
      env: registry.engineEnvironment(),
    });
    projectId = await lifecycle.addProject(repositoryPath);
  });

  test("IMG-47: a start without the stored digest makes no container", async () => {
    const current = requireLifecycle();
    const containerRegistry = requireRegistry();
    const repositoryName = `missing-digest-${target.runId}`;
    const pushed = containerRegistry.push(repositoryName, "1", { "marker.txt": "custom start\n" });
    const imageName = `${containerRegistry.address}/${repositoryName}:1`;
    await setProjectImage({
      name: imageName,
      digest: pushed.digest,
      at: current.parts.clock.now(),
    });
    containerRegistry.remove(repositoryName, pushed.digest);

    const beforeIds = new Set(
      current.deps.store.list(workspaceKind).map((stored) => stored.value.id),
    );
    const created = await createWorkspace(current.deps, {
      projectId: requireProjectId(),
      hostId: LOCAL_HOST_ID,
      name: "missing-digest",
      taskPrompt: "Start a workspace whose custom image digest is absent",
    });
    expect(created.kind).not.toBe("success");
    expect(JSON.stringify(created)).toContain(digestPrefix(pushed.digest));

    const after = current.deps.store
      .list(workspaceKind)
      .filter((stored) => !beforeIds.has(stored.value.id));
    expect(after).toHaveLength(1);
    const workspaceId = after[0]?.value.id;
    if (workspaceId === undefined) {
      throw new Bug("the failed workspace has no record");
    }

    const listed = await readEngine(target.engine, {
      args: [
        "ps",
        "--all",
        "--filter",
        `label=manamurl.workspace=${workspaceId}`,
        "--format",
        "{{.Names}}",
      ],
    });
    expect(listed.kind).toBe("success");
    if (listed.kind !== "success") {
      throw new Bug(`the engine could not list the containers: ${listed.message}`);
    }
    expect(listed.value.found).toBe(true);
    if (!listed.value.found) {
      throw new Bug("the engine did not answer the list of containers");
    }
    expect(decoder.decode(listed.value.item.stdout).trim()).toBe("");
  });

  test("IMG-8: the supervisor operates in the older system", async () => {
    const current = requireLifecycle();
    const separator = OLD_OS_IMAGE.indexOf("@");
    if (separator <= 0) {
      throw new Bug(`the older system image ${OLD_OS_IMAGE} has no digest`);
    }
    await setProjectImage({
      name: OLD_OS_IMAGE.slice(0, separator),
      digest: OLD_OS_IMAGE.slice(separator + 1),
      at: current.parts.clock.now(),
    });

    const created = await createWorkspace(current.deps, {
      projectId: requireProjectId(),
      hostId: LOCAL_HOST_ID,
      name: "older-system",
      taskPrompt: "Start a workspace from the older system image",
    });
    expect(created.kind).toBe("success");
    if (created.kind !== "success") {
      const external = created.externalText === undefined ? "" : `: ${created.externalText}`;
      throw new Bug(`the older-system workspace did not start: ${created.message}${external}`);
    }
    const workspaceId = created.value.workspaceId;
    const stored = current.deps.store.get(workspaceKind, [workspaceId]);
    expect(stored.found).toBe(true);
    if (!stored.found) {
      throw new Bug(`there is no workspace ${workspaceId}`);
    }
    expect(stored.item.state).toBe("running");

    const connected = await current.deps.links.connect(workspaceId);
    expect(connected.kind).toBe("success");
    if (connected.kind !== "success") {
      throw new Bug(`the workspace link did not open: ${connected.message}`);
    }
    const link = current.deps.links.get(workspaceId);
    expect(link.found).toBe(true);
    if (!link.found) {
      throw new Bug(`there is no link for workspace ${workspaceId}`);
    }
    const pong = await requestRead(link.item, "ping", {}, 1);
    expect(pong.kind).toBe("success");
    if (pong.kind !== "success") {
      throw new Bug(`the ping was not answered: ${JSON.stringify(pong)}`);
    }
    expect(pong.value).toBe("pong");

    const host = current.deps.hostOf(LOCAL_HOST_ID);
    expect(host.kind).toBe("success");
    if (host.kind !== "success") {
      throw new Bug(`the local host is not available: ${host.message}`);
    }
    const ldd = await runInMain(host.value.engine, workspaceId, ["ldd", "--version"]);
    expect(ldd.exitCode).toBe(0);
    const firstLine = ldd.stdout.split(/\r?\n/)[0] ?? "";
    expect(firstLine).toContain("2.31");
  });

  afterAll(async () => {
    const current = lifecycle;
    lifecycle = undefined;
    if (current !== undefined) {
      await current.close();
    }
    await target.cleanup();

    const failures: string[] = [];
    const commands = current?.commands ?? [];
    for (const name of madeImageNames(commands).reverse()) {
      if (name === OLD_OS_IMAGE || beforeImages.has(name)) {
        continue;
      }
      const inspected = await inspectObject(target.engine, { kind: "image", name });
      switch (inspected.kind) {
        case "success":
          if (!inspected.value.found) {
            continue;
          }
          break;
        case "failure":
        case "unknown":
          failures.push(`could not inspect image ${name}: ${inspected.message}`);
          continue;
        default:
          return assertNever(inspected);
      }
      const removed = await removeObject(target.engine, { kind: "image", name });
      if (removed.kind !== "success") {
        failures.push(`could not remove image ${name}: ${removed.message}`);
      }
    }

    const currentRegistry = registry;
    registry = undefined;
    if (currentRegistry !== undefined) {
      await currentRegistry.stop();
    }
    if (repositoryPath !== undefined) {
      await rm(repositoryPath, { recursive: true, force: true });
      repositoryPath = undefined;
    }
    if (failures.length > 0) {
      throw new Bug(`cleanup failed: ${failures.join("; ")}`);
    }
  });
});
