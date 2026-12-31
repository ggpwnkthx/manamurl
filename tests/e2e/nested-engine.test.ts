import { afterAll, beforeAll, expect, test } from "bun:test";
import { type AuditResult, createAudit } from "../../src/controller/containers/audit";
import type { HostEngine, ProgramResult } from "../../src/controller/containers/host-engine";
import { linkKernelReport } from "../../src/controller/containers/kernel-report";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { readEngineFacts } from "../../src/controller/hosts/engine-facts";
import type { HostFacts } from "../../src/controller/hosts/examination";
import { readSystemFacts } from "../../src/controller/hosts/system-facts";
import { ensureEngineImage } from "../../src/controller/images/engine-image-set";
import { createImageBuilder } from "../../src/controller/images/image-builder";
import { createEngineContainer } from "../../src/controller/nested-engine/engine-container";
import { requestRead } from "../../src/controller/transport/workspace-link";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import { known } from "../../src/shared/known";
import { engineWaitAnswer } from "../../src/shared/link/functions";
import { success } from "../../src/shared/outcome";
import { forEachTarget } from "../../src/testing/e2e-target";
import { type LinkedWorkspace, makeLinkedWorkspace } from "../../src/testing/linked-workspace";
import { targetBuildSettings } from "../../src/testing/target-images";

function statusField(status: string, field: string): string {
  const match = new RegExp(`^${field}:\\s+(\\S+)$`, "m").exec(status);
  if (match === null || match[1] === undefined) {
    throw new Error(`/proc/1/status has no ${field}`);
  }
  return match[1];
}

function hostDevicePaths(item: unknown): string[] {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    throw new Error("the inspect report of the engine container is not an object");
  }
  const hostConfig = (item as Record<string, unknown>).HostConfig;
  if (typeof hostConfig !== "object" || hostConfig === null || Array.isArray(hostConfig)) {
    throw new Error("the inspect report has no HostConfig");
  }
  const devices = (hostConfig as Record<string, unknown>).Devices;
  if (!Array.isArray(devices)) {
    throw new Error("the inspect report has no HostConfig.Devices");
  }
  return devices.map((device) => {
    if (typeof device !== "object" || device === null || Array.isArray(device)) {
      throw new Error("a device entry is not an object");
    }
    const path = (device as Record<string, unknown>).PathOnHost;
    if (typeof path !== "string") {
      throw new Error("a device entry has no PathOnHost");
    }
    return path;
  });
}

function createCommandDevicePaths(item: unknown): string[] {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    throw new Error("the inspect report of the engine container is not an object");
  }
  const config = (item as Record<string, unknown>).Config;
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    throw new Error("the inspect report has no Config");
  }
  const createCommand = (config as Record<string, unknown>).CreateCommand;
  let words: string[];
  if (Array.isArray(createCommand) && createCommand.every((word) => typeof word === "string")) {
    words = createCommand;
  } else if (typeof createCommand === "string") {
    words = createCommand.split(/\s+/).filter((word) => word.length > 0);
  } else {
    throw new Error("the inspect report has no Config.CreateCommand");
  }
  const paths: string[] = [];
  for (let index = 0; index < words.length; index += 1) {
    if (words[index] !== "--device") {
      continue;
    }
    const path = words[index + 1];
    if (path === undefined) {
      throw new Error("Config.CreateCommand has --device without a path");
    }
    paths.push(path);
    index += 1;
  }
  return paths;
}

async function execInEngine(
  engine: HostEngine,
  container: string,
  argv: string[],
): Promise<ProgramResult> {
  const result = await engine.run(["exec", container, ...argv]);
  if (result.kind !== "success") {
    throw new Error(`${result.message} ${result.externalText ?? ""}`);
  }
  return result.value;
}

async function removeContainer(engine: HostEngine, name: string): Promise<void> {
  const result = await engine.change(["rm", "--force", name]);
  switch (result.kind) {
    case "success":
      return;
    case "failure":
      if (result.reason === "absent") {
        return;
      }
      throw new Error(result.message);
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

async function removeVolume(engine: HostEngine, name: string): Promise<void> {
  const result = await engine.change(["volume", "rm", name]);
  switch (result.kind) {
    case "success":
      return;
    case "failure":
      if (result.reason === "absent") {
        return;
      }
      throw new Error(result.message);
    case "unknown":
      throw new Error(result.message);
    default:
      return assertNever(result);
  }
}

forEachTarget("nested engine container", (target) => {
  let workspace: LinkedWorkspace | undefined;
  let engineName = "";
  let volumeName = "";
  let rootlessPodman = false;

  const currentWorkspace = (): LinkedWorkspace => {
    if (workspace === undefined) {
      throw new Error("the linked workspace is not ready");
    }
    return workspace;
  };

  beforeAll(async () => {
    const engineFacts = await readEngineFacts(target.engine);
    if (engineFacts.kind !== "success") {
      throw new Error(`${engineFacts.kind}: ${engineFacts.message}`);
    }
    rootlessPodman =
      engineFacts.value.kind === "podman" &&
      engineFacts.value.rootless.known &&
      engineFacts.value.rootless.value;
    const systemFacts = await readSystemFacts(target.engine.route, target.engine.clock);
    if (systemFacts.kind !== "success") {
      throw new Error(`${systemFacts.kind}: ${systemFacts.message}`);
    }
    const at = target.engine.clock.now();
    const facts: HostFacts = {
      engine: engineFacts.value,
      system: systemFacts.value,
      mark: known("e2e", at),
      at,
    };
    const image = await ensureEngineImage(createImageBuilder(), {
      hostId: target.name,
      engine: target.engine,
      settings: targetBuildSettings(target),
      facts,
    });
    if (image.kind !== "success") {
      throw new Error(`${image.kind}: ${image.message} ${image.externalText ?? ""}`);
    }
    const linked = await makeLinkedWorkspace(target, { nestedEngine: true });
    workspace = linked;
    const names = workspaceNames(linked.workspaceId);
    engineName = names.engine;
    volumeName = names.engineVolume;
    const created = await createEngineContainer(linked.engine, {
      workspaceId: linked.workspaceId,
      projectId: `${target.runId}aaaa`,
      image: image.value,
      processLimit: 512,
      gateAddress: undefined,
    });
    if (created.kind !== "success") {
      throw new Error(`${created.kind}: ${created.message} ${created.externalText ?? ""}`);
    }
    engineName = created.value.name;
  }, 2700000);

  afterAll(async () => {
    if (workspace === undefined) {
      return;
    }
    if (engineName !== "") {
      await removeContainer(workspace.engine, engineName);
    }
    if (volumeName !== "") {
      await removeVolume(workspace.engine, volumeName);
    }
    await workspace.cleanup();
  }, 300000);

  test("NST-1 NST-2: the two containers share only the network", async () => {
    const linked = currentWorkspace();
    const mainNet = await linked.exec(["readlink", "/proc/self/ns/net"]);
    expect(mainNet.exitCode).toBe(0);
    const engineNet = await execInEngine(linked.engine, engineName, [
      "readlink",
      "/proc/self/ns/net",
    ]);
    expect(engineNet.exitCode).toBe(0);
    expect(engineNet.stdout.trim()).toBe(mainNet.stdout.trim());

    for (const namespace of ["pid", "mnt"]) {
      const mainNamespace = await linked.exec(["readlink", `/proc/self/ns/${namespace}`]);
      expect(mainNamespace.exitCode).toBe(0);
      const engineNamespace = await execInEngine(linked.engine, engineName, [
        "readlink",
        `/proc/self/ns/${namespace}`,
      ]);
      expect(engineNamespace.exitCode).toBe(0);
      expect(engineNamespace.stdout.trim()).not.toBe(mainNamespace.stdout.trim());
    }
  });

  test("NST-9: a file of the workspace is in the engine container", async () => {
    const linked = currentWorkspace();
    const written = await linked.exec(["sh", "-c", "printf abc > /workspace/a"]);
    expect(written.exitCode).toBe(0);
    const read = await execInEngine(linked.engine, engineName, ["cat", "/workspace/a"]);
    expect(read.exitCode).toBe(0);
    expect(read.stdout).toBe("abc");
  });

  test("NST-20 NST-21: the kernel shows the two capabilities", async () => {
    const linked = currentWorkspace();
    const status = await execInEngine(linked.engine, engineName, ["cat", "/proc/1/status"]);
    expect(status.exitCode).toBe(0);
    expect(statusField(status.stdout, "CapBnd")).toBe("00000000000000c0");
    expect(statusField(status.stdout, "NoNewPrivs")).toBe("0");
  });

  test("NST-23: the engine report has the two devices", async () => {
    const linked = currentWorkspace();
    const inspected = await linked.engine.inspect("container", engineName);
    expect(inspected.kind).toBe("success");
    if (inspected.kind !== "success") {
      throw new Error(inspected.message);
    }
    expect(inspected.value.found).toBe(true);
    if (!inspected.value.found) {
      throw new Error(`the engine has no report for ${engineName}`);
    }
    const paths = hostDevicePaths(inspected.value.item);
    if (paths.length > 0) {
      expect([...new Set(paths)].sort()).toEqual(["/dev/fuse", "/dev/net/tun"]);
      return;
    }
    expect(rootlessPodman).toBe(true);
    const commandPaths = createCommandDevicePaths(inspected.value.item);
    expect([...new Set(commandPaths)].sort()).toEqual(["/dev/fuse", "/dev/net/tun"]);
    const present = await execInEngine(linked.engine, engineName, [
      "sh",
      "-c",
      "test -c /dev/fuse && test -c /dev/net/tun",
    ]);
    expect(present.exitCode).toBe(0);
  });

  test("NST-29: the engine container has the filter", async () => {
    const linked = currentWorkspace();
    const status = await execInEngine(linked.engine, engineName, ["cat", "/proc/1/status"]);
    expect(status.exitCode).toBe(0);
    expect(statusField(status.stdout, "Seccomp")).toBe("2");
    const inEngine = await execInEngine(linked.engine, engineName, ["unshare", "-U", "true"]);
    expect(inEngine.exitCode).toBe(0);
    const inMain = await linked.exec(["unshare", "-U", "true"]);
    expect(inMain.exitCode).not.toBe(0);
  });

  test("NST-22 NST-24: a real engine container passes the audit", async () => {
    const linked = currentWorkspace();
    const recorded: AuditResult[] = [];
    const audit = createAudit({
      engine: linked.engine,
      kernelReport: linkKernelReport(linked.link),
      clock: systemClock,
      record: async (result) => {
        recorded.push(result);
        return success(true);
      },
    });
    const result = await audit([
      { name: linked.main, role: "workspace" },
      { name: engineName, role: "engine" },
    ]);
    expect(result).toEqual(success(true));
    expect(recorded).toHaveLength(1);
    const containers = recorded[0]?.containers ?? [];
    expect(containers.map((container) => container.role).sort()).toEqual(["engine", "workspace"]);
    for (const container of containers) {
      const check = container.checks.find((entry) => entry.id === "seccomp-profile");
      expect(check?.state).toBe("ok");
    }
  });
  test("NST-5: the clients in the main container reach the nested engine", async () => {
    const linked = currentWorkspace();
    const env = await linked.exec(["env"]);
    expect(env.exitCode).toBe(0);
    const lines = env.stdout.split("\n");
    expect(lines).toContain("DOCKER_HOST=tcp://127.0.0.1:2375");
    expect(lines).toContain("CONTAINER_HOST=tcp://127.0.0.1:2375");

    const waited = await requestRead(linked.link, "engine.wait", {}, 1);
    expect(waited.kind).toBe("success");
    if (waited.kind !== "success") {
      throw new Error(waited.message);
    }
    expect(engineWaitAnswer(false, waited.value)).toEqual({
      kind: "success",
      value: { ready: true },
    });

    const docker = await linked.exec(["docker", "info"]);
    expect(docker.exitCode).toBe(0);
    const podman = await linked.exec(["podman", "info"]);
    expect(podman.exitCode).toBe(0);
  });

  test("NST-5: a workspace without a nested engine has no variables", async () => {
    const linked = await makeLinkedWorkspace(target);
    try {
      const env = await linked.exec(["env"]);
      expect(env.exitCode).toBe(0);
      const lines = env.stdout.split("\n");
      expect(lines.some((line) => line.startsWith("DOCKER_HOST="))).toBe(false);
      expect(lines.some((line) => line.startsWith("CONTAINER_HOST="))).toBe(false);
    } finally {
      await linked.cleanup();
    }
  });

  test("LNK-14: a real supervisor answers for its nested engine", async () => {
    const linked = currentWorkspace();
    const withoutDetails = await requestRead(linked.link, "engine.wait", {}, 1);
    expect(withoutDetails).toEqual({ kind: "success", value: true });
    if (withoutDetails.kind !== "success") {
      throw new Error(withoutDetails.message);
    }
    expect(engineWaitAnswer(false, withoutDetails.value)).toEqual({
      kind: "success",
      value: { ready: true },
    });
    const withDetails = await requestRead(linked.link, "engine.wait", { details: true }, 1);
    expect(withDetails).toEqual({ kind: "success", value: { ready: true } });
    if (withDetails.kind !== "success") {
      throw new Error(withDetails.message);
    }
    expect(engineWaitAnswer(true, withDetails.value)).toEqual({
      kind: "success",
      value: { ready: true },
    });
  });
});
