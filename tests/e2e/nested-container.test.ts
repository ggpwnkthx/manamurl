import { afterAll, beforeAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { HostEngine, ProgramResult } from "../../src/controller/containers/host-engine";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { readHostProgram } from "../../src/controller/engine-results/engine";
import { readEngineFacts } from "../../src/controller/hosts/engine-facts";
import type { HostFacts } from "../../src/controller/hosts/examination";
import { readSystemFacts } from "../../src/controller/hosts/system-facts";
import { ensureEngineImage } from "../../src/controller/images/engine-image-set";
import { createImageBuilder } from "../../src/controller/images/image-builder";
import { createEngineContainer } from "../../src/controller/nested-engine/engine-container";
import { requestRead } from "../../src/controller/transport/workspace-link";
import { assertNever } from "../../src/shared/bug";
import { known } from "../../src/shared/known";
import { forEachTarget } from "../../src/testing/e2e-target";
import { type LinkedWorkspace, makeLinkedWorkspace } from "../../src/testing/linked-workspace";
import { targetBuildSettings } from "../../src/testing/target-images";

const LOG_TAIL = "40";
const HOST_READ_LIMIT_MS = 60000;
const decoder = new TextDecoder();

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

async function engineLogTail(engine: HostEngine, name: string): Promise<string> {
  const result = await engine.read(["logs", "--tail", LOG_TAIL, name]);
  if (result.kind === "success") {
    return `${result.value.stdout}${result.value.stderr}`;
  }
  return `${result.kind}: ${result.message} ${result.externalText ?? ""}`;
}

async function execInEngine(
  engine: HostEngine,
  container: string,
  argv: string[],
): Promise<ProgramResult> {
  const result = await engine.run(["exec", container, ...argv]);
  if (result.kind !== "success") {
    throw new Error(`${result.kind}: ${result.message} ${result.externalText ?? ""}`);
  }
  return result.value;
}

function failureText(result: ProgramResult): string {
  return `exit ${result.exitCode}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`;
}

async function requireMainCommand(
  workspace: LinkedWorkspace,
  engineName: string,
  description: string,
  argv: string[],
): Promise<ProgramResult> {
  const result = await workspace.exec(argv);
  if (result.exitCode !== 0) {
    const log = await engineLogTail(workspace.engine, engineName);
    console.error(`engine container log after ${description}:\n${log}`);
    throw new Error(`${description} failed: ${failureText(result)}`);
  }
  return result;
}

async function requireEngineCommand(
  workspace: LinkedWorkspace,
  engineName: string,
  description: string,
  argv: string[],
): Promise<ProgramResult> {
  const result = await execInEngine(workspace.engine, engineName, argv);
  if (result.exitCode !== 0) {
    const log = await engineLogTail(workspace.engine, engineName);
    console.error(`engine container log after ${description}:\n${log}`);
    throw new Error(`${description} failed: ${failureText(result)}`);
  }
  return result;
}

type ProcessRow = { pid: number; ppid: number; args: string };

function parseProcesses(text: string): Map<number, ProcessRow> {
  const map = new Map<number, ProcessRow>();
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (match === null) {
      continue;
    }
    const pid = Number(match[1]);
    const ppid = Number(match[2]);
    const args = match[3] ?? "";
    map.set(pid, { pid, ppid, args });
  }
  return map;
}

function isSleep4242(args: string): boolean {
  const words = args.trim().split(/\s+/);
  const first = words[0];
  if (first === undefined) {
    return false;
  }
  const base = first.slice(first.lastIndexOf("/") + 1);
  return base === "sleep" && words[1] === "4242";
}

function reachesAncestor(
  processes: Map<number, ProcessRow>,
  pid: number,
  ancestor: number,
): boolean {
  const seen = new Set<number>();
  let current = pid;
  for (;;) {
    if (current === ancestor) {
      return true;
    }
    if (seen.has(current)) {
      return false;
    }
    seen.add(current);
    const row = processes.get(current);
    if (row === undefined) {
      return false;
    }
    current = row.ppid;
  }
}

function findNestedSleepPid(psOutput: string, enginePid: number): number {
  const processes = parseProcesses(psOutput);
  const matches: number[] = [];
  for (const row of processes.values()) {
    if (isSleep4242(row.args) && reachesAncestor(processes, row.pid, enginePid)) {
      matches.push(row.pid);
    }
  }
  if (matches.length !== 1) {
    throw new Error(
      `expected one sleep 4242 below engine pid ${enginePid}, found ${matches.length}: ${matches.join(",")}`,
    );
  }
  const pid = matches[0];
  if (pid === undefined) {
    throw new Error("the nested sleep process has no pid");
  }
  return pid;
}

function statePid(item: unknown): number {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    throw new Error("the inspect report of the engine container is not an object");
  }
  const state = (item as Record<string, unknown>).State;
  if (typeof state !== "object" || state === null || Array.isArray(state)) {
    throw new Error("the inspect report of the engine container has no State");
  }
  const pid = (state as Record<string, unknown>).Pid;
  if (typeof pid !== "number" || !Number.isInteger(pid) || pid <= 0) {
    throw new Error("the inspect report of the engine container has no State.Pid");
  }
  return pid;
}

forEachTarget("nested container", (target) => {
  let workspace: LinkedWorkspace | undefined;
  let engineName = "";
  let volumeName = "";
  let probeIdU = "";
  let probeUidMap = "";
  let probeFileOwner = "";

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
    const waited = await requestRead(linked.link, "engine.wait", {}, 1);
    if (waited.kind !== "success") {
      throw new Error(`${waited.kind}: ${waited.message}`);
    }
    if (waited.value !== true) {
      throw new Error("the nested engine did not become ready");
    }

    const script = readFileSync(
      join(import.meta.dir, "../../src/testing/nested-rootfs.sh"),
      "utf8",
    );
    await requireMainCommand(linked, engineName, "copy nested-rootfs.sh", [
      "sh",
      "-c",
      `cat > /workspace/nested-rootfs.sh <<'MANAMURL_NESTED_ROOTFS'\n${script}\nMANAMURL_NESTED_ROOTFS\nchmod 0755 /workspace/nested-rootfs.sh`,
    ]);
    await requireMainCommand(linked, engineName, "nested-rootfs.sh", [
      "sh",
      "/workspace/nested-rootfs.sh",
      "/workspace/nested-rootfs",
    ]);
    await requireMainCommand(linked, engineName, "docker import", [
      "sh",
      "-c",
      "tar -C /workspace/nested-rootfs -c . | docker import - manamurl-test/root",
    ]);
    await requireMainCommand(linked, engineName, "docker run probe", [
      "docker",
      "run",
      "-d",
      "--name",
      "probe",
      "-v",
      "/workspace:/workspace",
      "manamurl-test/root",
      "sleep",
      "4242",
    ]);
    const id = await requireMainCommand(linked, engineName, "docker exec probe id -u", [
      "docker",
      "exec",
      "probe",
      "id",
      "-u",
    ]);
    probeIdU = id.stdout.trim();
    const map = await requireMainCommand(linked, engineName, "docker exec probe uid_map", [
      "docker",
      "exec",
      "probe",
      "cat",
      "/proc/self/uid_map",
    ]);
    probeUidMap = map.stdout;
    await requireMainCommand(linked, engineName, "docker exec probe touch", [
      "docker",
      "exec",
      "probe",
      "touch",
      "/workspace/from-nested",
    ]);
    const owner = await requireEngineCommand(linked, engineName, "stat from-nested", [
      "stat",
      "-c",
      "%u",
      "/workspace/from-nested",
    ]);
    probeFileOwner = owner.stdout.trim();
  }, 2700000);

  afterAll(async () => {
    const linked = workspace;
    if (linked === undefined) {
      return;
    }
    if (engineName !== "") {
      await removeContainer(linked.engine, engineName);
    }
    if (volumeName !== "") {
      await removeVolume(linked.engine, volumeName);
    }
    await linked.cleanup();
  }, 300000);

  test("NST-13: nested root writes files as user 59000", () => {
    expect(probeIdU).toBe("0");
    expect(probeFileOwner).toBe("59000");
  });

  test("TST-13: nested root is an unprivileged user on the host", async () => {
    const linked = currentWorkspace();
    const mapLines = probeUidMap
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    expect(mapLines.length).toBeGreaterThan(0);
    const firstMap = mapLines[0]?.split(/\s+/) ?? [];
    expect(firstMap[0]).toBe("0");
    expect(firstMap[1]).toBeDefined();
    expect(firstMap[1]).not.toBe("0");

    const inspected = await linked.engine.inspect("container", engineName);
    if (inspected.kind !== "success") {
      throw new Error(`${inspected.kind}: ${inspected.message}`);
    }
    if (!inspected.value.found) {
      throw new Error(`the engine has no report for ${engineName}`);
    }
    const enginePid = statePid(inspected.value.item);
    const listed = await readHostProgram(
      target.engine.route,
      target.engine.clock,
      ["ps", "-e", "-o", "pid=,ppid=,args="],
      HOST_READ_LIMIT_MS,
    );
    if (listed.kind !== "success") {
      throw new Error(`${listed.kind}: ${listed.message} ${listed.externalText ?? ""}`);
    }
    const sleepPid = findNestedSleepPid(decoder.decode(listed.value.stdout), enginePid);
    const status = await linked.engine.readHostFile(`/proc/${sleepPid}/status`);
    if (status.kind !== "success") {
      throw new Error(`${status.kind}: ${status.message} ${status.externalText ?? ""}`);
    }
    const uidLine = /^Uid:\s+(.+)$/m.exec(status.value);
    expect(uidLine).not.toBeNull();
    if (uidLine === null) {
      return;
    }
    const firstUid = uidLine[1]?.trim().split(/\s+/)[0];
    expect(firstUid).toBeDefined();
    expect(firstUid).not.toBe("0");
  });

  test("NST-13: the agent builds and runs an image", async () => {
    const linked = currentWorkspace();
    await requireMainCommand(linked, engineName, "write Dockerfile", [
      "sh",
      "-c",
      `mkdir -p /workspace/build-image && cat > /workspace/build-image/Dockerfile <<'MANAMURL_DOCKERFILE'
FROM manamurl-test/root
RUN ["touch", "/made"]
MANAMURL_DOCKERFILE
`,
    ]);
    await requireMainCommand(linked, engineName, "docker build", [
      "docker",
      "build",
      "-t",
      "manamurl-test/made",
      "/workspace/build-image",
    ]);
    await requireMainCommand(linked, engineName, "podman run", [
      "podman",
      "run",
      "--rm",
      "manamurl-test/made",
      "stat",
      "/made",
    ]);
  });
});
