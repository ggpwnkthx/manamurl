import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAudit } from "../../src/controller/containers/audit";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import {
  prepareNewGate,
  type ReplacementInput,
  replaceGate,
  switchGates,
} from "../../src/controller/network-access/gate-replacement";
import { readGateState } from "../../src/controller/network-access/probe-gate";
import { resumeReplacement } from "../../src/controller/network-access/resume-replacement";
import { addressAt } from "../../src/controller/network-access/workspace-network";
import { openStore } from "../../src/controller/store/store";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import type { GateRules } from "../../src/shared/gate-rules";
import { failure, success } from "../../src/shared/outcome";
import { ALL_RECORD_KINDS } from "../../src/shared/records/all-kinds";
import { forEachTarget } from "../../src/testing/e2e-target";
import { realEnvironment } from "../../src/testing/isolation";
import { startTestDestination, type TestDestination } from "../../src/testing/test-destination";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function labelOf(item: unknown, key: string): string | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const record = item as Record<string, unknown>;
  const candidates: unknown[] = [record.labels, record.Labels];
  const config = record.Config;
  if (typeof config === "object" && config !== null && !Array.isArray(config)) {
    const configRecord = config as Record<string, unknown>;
    candidates.push(configRecord.Labels, configRecord.labels);
  }
  for (const candidate of candidates) {
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      continue;
    }
    const value = (candidate as Record<string, unknown>)[key];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

async function subnetOf(workspace: TestWorkspace): Promise<string> {
  const names = workspaceNames(workspace.id);
  const inspected = await workspace.engine.inspect("network", names.network);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      throw new Error(inspected.message);
    case "success": {
      if (!inspected.value.found) {
        throw new Error(`the network ${names.network} does not exist`);
      }
      const subnet = labelOf(inspected.value.item, "manamurl.subnet");
      if (subnet === undefined) {
        throw new Error(`the network ${names.network} has no subnet label`);
      }
      return subnet;
    }
    default:
      return assertNever(inspected);
  }
}

function stateOf(result: Awaited<ReturnType<typeof readGateState>>): {
  running: boolean;
  address: string | undefined;
  rules: string | undefined;
} {
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  if (!result.value.found) {
    throw new Error("the gate is absent");
  }
  return result.value.item;
}

async function containerIdOf(workspace: TestWorkspace): Promise<string> {
  const inspected = await workspace.engine.inspect("container", workspace.name);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      throw new Error(inspected.message);
    case "success": {
      if (!inspected.value.found) {
        throw new Error(`the container ${workspace.name} does not exist`);
      }
      const item = inspected.value.item;
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        throw new Error(`the container ${workspace.name} has no readable report`);
      }
      const id = (item as Record<string, unknown>).Id;
      if (typeof id !== "string" || id.length === 0) {
        throw new Error(`the container ${workspace.name} has no identifier`);
      }
      return id;
    }
    default:
      return assertNever(inspected);
  }
}

async function removeNewGate(workspace: TestWorkspace, name: string): Promise<void> {
  const removed = await workspace.engine.change(["rm", "--force", name]);
  switch (removed.kind) {
    case "success":
      return;
    case "failure":
      if (removed.reason === "absent") {
        return;
      }
      throw new Error(removed.message);
    case "unknown":
      throw new Error(removed.message);
    default:
      return assertNever(removed);
  }
}

function killProcess(child: { pid: number }): void {
  try {
    process.kill(child.pid, "SIGKILL");
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (code === "ESRCH") {
      return;
    }
    throw error;
  }
}

async function killAfterSecondNetworkDisconnect(child: {
  pid: number;
  stdout: ReadableStream<Uint8Array>;
}): Promise<number> {
  const reader = child.stdout.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let count = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.includes("network disconnect")) {
          count += 1;
          if (count === 2) {
            killProcess(child);
            return count;
          }
        }
        newline = buffer.indexOf("\n");
      }
    }
  } finally {
    reader.releaseLock();
  }
  return count;
}

forEachTarget("gate replacement", (target) => {
  let destination: TestDestination | undefined;
  let workspace: TestWorkspace | undefined;
  let workspaceSubnet = "";
  let workspaceProjectId = "";
  let targetEngine: EngineAccess | undefined;

  beforeAll(async () => {
    targetEngine = target.engine;
    workspaceProjectId = `${target.runId}aaaa`;
    destination = await startTestDestination(target);
    workspace = await makeTestWorkspace(target, {
      projectId: workspaceProjectId,
      network: { mode: "allowlist", rules: { mode: "allowlist", allow: ["listed.test"] } },
    });
    await destination.attach(workspaceNames(workspace.id).gate);
    workspaceSubnet = await subnetOf(workspace);
  });

  afterAll(async () => {
    const current = workspace;
    try {
      if (current !== undefined) {
        const names = workspaceNames(current.id);
        const inspected = await current.engine.inspect("container", names.newGate);
        switch (inspected.kind) {
          case "failure":
          case "unknown":
            throw new Error(inspected.message);
          case "success": {
            if (
              inspected.value.found &&
              labelOf(inspected.value.item, "manamurl.workspace") === current.id
            ) {
              await removeNewGate(current, names.newGate);
            }
            break;
          }
          default:
            return assertNever(inspected);
        }
        await current.cleanup();
      }
    } finally {
      if (destination !== undefined) {
        await destination.cleanup();
      }
    }
  });

  test("EGR-49: the two gates run at offset 4 and offset 2", async () => {
    if (
      destination === undefined ||
      workspace === undefined ||
      targetEngine === undefined ||
      workspaceSubnet === ""
    ) {
      throw new Error("the shared destination and workspace are not ready");
    }
    const readyDestination: TestDestination = destination;
    const readyWorkspace: TestWorkspace = workspace;
    const names = workspaceNames(readyWorkspace.id);
    const oldRules: GateRules = { mode: "allowlist", allow: ["listed.test"] };
    const newRules: GateRules = { mode: "allowlist", allow: ["unlisted.test"] };
    const input: ReplacementInput = {
      workspaceId: readyWorkspace.id,
      projectId: workspaceProjectId,
      network: names.network,
      subnet: workspaceSubnet,
      image: readyWorkspace.images.workspace,
      newRules,
      oldRules,
    };
    const realAudit = createAudit({
      engine: readyWorkspace.engine,
      kernelReport: async () => failure("refused", "not used"),
      clock: systemClock,
      record: async () => success(true),
      requireWorkspace: false,
    });

    let running = true;
    const answers: string[] = [];
    const poller = (async () => {
      while (running) {
        const answer = await readyWorkspace.exec([
          "curl",
          "--silent",
          "--show-error",
          "--max-time",
          "20",
          "http://listed.test/",
        ]);
        answers.push(answer.stdout);
        if (!running) {
          break;
        }
        await new Promise<void>((resolve) => {
          systemClock.after(1000, () => resolve());
        });
      }
    })();

    try {
      const result = await prepareNewGate(
        {
          engine: readyWorkspace.engine,
          clock: systemClock,
          audit: async (targets) => {
            for (const entry of targets) {
              await readyDestination.attach(entry.name);
            }
            return await realAudit(targets);
          },
          notify: async () => success<true>(true),
        },
        input,
      );
      expect(result).toEqual(success(true));
      running = false;
      await poller;
      expect(answers.length).toBeGreaterThanOrEqual(1);
      for (const answer of answers) {
        expect(answer).toContain("destination 80");
      }

      const oldState = stateOf(
        await readGateState(readyWorkspace.engine, names.gate, names.network),
      );
      const newState = stateOf(
        await readGateState(readyWorkspace.engine, names.newGate, names.network),
      );
      expect(oldState.address).toBe(addressAt(workspaceSubnet, 2));
      expect(newState.address).toBe(addressAt(workspaceSubnet, 4));

      const refused = await readyWorkspace.exec([
        "curl",
        "--silent",
        "--show-error",
        "--max-time",
        "20",
        "--output",
        "/dev/null",
        "--write-out",
        "%{http_code}",
        "http://unlisted.test/",
      ]);
      expect(refused.stdout.trim()).toBe("403");
    } finally {
      running = false;
      try {
        await poller;
      } finally {
        await removeNewGate(readyWorkspace, names.newGate);
      }
    }
  });

  test("EGR-51 EGR-52: the new rules apply at the same address", async () => {
    if (
      destination === undefined ||
      workspace === undefined ||
      targetEngine === undefined ||
      workspaceSubnet === ""
    ) {
      throw new Error("the shared destination and workspace are not ready");
    }
    const readyDestination: TestDestination = destination;
    const readyWorkspace: TestWorkspace = workspace;
    const names = workspaceNames(readyWorkspace.id);
    const oldRules: GateRules = { mode: "allowlist", allow: ["listed.test"] };
    const newRules: GateRules = { mode: "allowlist", allow: ["unlisted.test"] };
    const input: ReplacementInput = {
      workspaceId: readyWorkspace.id,
      projectId: workspaceProjectId,
      network: names.network,
      subnet: workspaceSubnet,
      image: readyWorkspace.images.workspace,
      newRules,
      oldRules,
    };
    const realAudit = createAudit({
      engine: readyWorkspace.engine,
      kernelReport: async () => failure("refused", "not used"),
      clock: systemClock,
      record: async () => success(true),
      requireWorkspace: false,
    });
    const deps = {
      engine: readyWorkspace.engine,
      clock: systemClock,
      audit: async (
        targets: { name: string; role: "workspace" | "egress" | "engine" | "helper" | "room" }[],
      ) => {
        for (const entry of targets) {
          await readyDestination.attach(entry.name);
        }
        return await realAudit(targets);
      },
      notify: async () => success<true>(true),
    };

    const idBefore = await containerIdOf(readyWorkspace);
    const envBefore = await readyWorkspace.exec(["printenv"]);

    const prepared = await prepareNewGate(deps, input);
    expect(prepared).toEqual(success(true));
    const switched = await switchGates(deps, input);
    expect(switched).toEqual(success(true));

    const allowed = await readyWorkspace.exec([
      "curl",
      "--silent",
      "--show-error",
      "--max-time",
      "20",
      "http://unlisted.test/",
    ]);
    expect(allowed.stdout).toContain("destination 80");

    const refused = await readyWorkspace.exec([
      "curl",
      "--silent",
      "--show-error",
      "--max-time",
      "20",
      "--output",
      "/dev/null",
      "--write-out",
      "%{http_code}",
      "http://listed.test/",
    ]);
    expect(refused.stdout.trim()).toBe("403");

    const gateState = stateOf(
      await readGateState(readyWorkspace.engine, names.gate, names.network),
    );
    expect(gateState.address).toBe(addressAt(workspaceSubnet, 2));
    expect(gateState.rules).toBe(JSON.stringify(newRules));
    const newState = await readGateState(readyWorkspace.engine, names.newGate, names.network);
    expect(newState.kind).toBe("success");
    if (newState.kind === "success") {
      expect(newState.value.found).toBe(false);
    }

    const envAfter = await readyWorkspace.exec(["printenv"]);
    expect(envAfter.stdout).toBe(envBefore.stdout);
    expect(await containerIdOf(readyWorkspace)).toBe(idBefore);
  });

  test("EGR-51: there is no time with open access", async () => {
    if (
      destination === undefined ||
      workspace === undefined ||
      targetEngine === undefined ||
      workspaceSubnet === ""
    ) {
      throw new Error("the shared destination and workspace are not ready");
    }
    const readyDestination: TestDestination = destination;
    const readyWorkspace: TestWorkspace = workspace;
    const names = workspaceNames(readyWorkspace.id);
    const oldRules: GateRules = { mode: "allowlist", allow: ["unlisted.test"] };
    const newRules: GateRules = { mode: "allowlist", allow: ["listed.test"] };
    const input: ReplacementInput = {
      workspaceId: readyWorkspace.id,
      projectId: workspaceProjectId,
      network: names.network,
      subnet: workspaceSubnet,
      image: readyWorkspace.images.workspace,
      newRules,
      oldRules,
    };
    const realAudit = createAudit({
      engine: readyWorkspace.engine,
      kernelReport: async () => failure("refused", "not used"),
      clock: systemClock,
      record: async () => success(true),
      requireWorkspace: false,
    });
    const deps = {
      engine: readyWorkspace.engine,
      clock: systemClock,
      audit: async (
        targets: { name: string; role: "workspace" | "egress" | "engine" | "helper" | "room" }[],
      ) => {
        for (const entry of targets) {
          await readyDestination.attach(entry.name);
        }
        return await realAudit(targets);
      },
      notify: async () => success<true>(true),
    };

    const logPath = "/tmp/manamurl-m2-s4-t07-open.log";
    const stopPath = "/tmp/manamurl-m2-s4-t07-stop";
    const pidPath = "/tmp/manamurl-m2-s4-t07-pid";
    const startedPath = "/tmp/manamurl-m2-s4-t07-started";
    const destinationAddress = destination.address;
    const gateAddress = addressAt(workspaceSubnet, 2);
    const startScript = [
      `rm -f ${logPath} ${stopPath} ${pidPath} ${startedPath}`,
      "(",
      `  echo started > ${startedPath}`,
      `  while [ ! -f ${stopPath} ]; do`,
      `    curl --noproxy '*' --silent --show-error --connect-timeout 1 --max-time 1 --output /dev/null "http://${destinationAddress}/"`,
      `    echo "direct $?" >> ${logPath}`,
      `    code=$(curl --silent --show-error --connect-timeout 1 --max-time 2 --proxy "http://${gateAddress}:3128" --output /dev/null --write-out "%{http_code}" "http://169.254.169.254/" 2>/dev/null || true)`,
      `    echo "gate $code" >> ${logPath}`,
      "    sleep 0.2",
      "  done",
      ") >/dev/null 2>&1 &",
      `echo $! > ${pidPath}`,
    ].join("\n");
    const started = await readyWorkspace.exec(["sh", "-c", startScript]);
    expect(started.exitCode).toBe(0);
    await readyWorkspace.exec(["sh", "-c", `until [ -f ${startedPath} ]; do sleep 0.05; done`]);

    let lines: string[] = [];
    try {
      const prepared = await prepareNewGate(deps, input);
      expect(prepared).toEqual(success(true));
      const switched = await switchGates(deps, input);
      expect(switched).toEqual(success(true));
    } finally {
      const stopped = await readyWorkspace.exec([
        "sh",
        "-c",
        `touch ${stopPath}; while kill -0 $(cat ${pidPath}) 2>/dev/null; do sleep 0.05; done; cat ${logPath}`,
      ]);
      expect(stopped.exitCode).toBe(0);
      lines = stopped.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
    }

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      if (line.startsWith("direct ")) {
        expect(line).not.toBe("direct 0");
      } else if (line.startsWith("gate ")) {
        const status = line.slice("gate ".length);
        expect(["403", "000"]).toContain(status);
      } else {
        throw new Error(`unexpected loop line: ${line}`);
      }
    }

    const gateState = stateOf(
      await readGateState(readyWorkspace.engine, names.gate, names.network),
    );
    expect(gateState.address).toBe(addressAt(workspaceSubnet, 2));
    expect(gateState.rules).toBe(JSON.stringify(newRules));
  });

  test("EGR-54 EGR-57: a new gate that fails its audit goes away", async () => {
    if (
      destination === undefined ||
      workspace === undefined ||
      targetEngine === undefined ||
      workspaceSubnet === ""
    ) {
      throw new Error("the shared destination and workspace are not ready");
    }
    const readyWorkspace: TestWorkspace = workspace;
    const names = workspaceNames(readyWorkspace.id);
    const oldRules: GateRules = { mode: "allowlist", allow: ["listed.test"] };
    const newRules: GateRules = { mode: "allowlist", allow: ["unlisted.test"] };
    const input: ReplacementInput = {
      workspaceId: readyWorkspace.id,
      projectId: workspaceProjectId,
      network: names.network,
      subnet: workspaceSubnet,
      image: readyWorkspace.images.workspace,
      newRules,
      oldRules,
    };
    const notices: string[] = [];
    try {
      const result = await replaceGate(
        {
          engine: readyWorkspace.engine,
          clock: systemClock,
          audit: async () => failure("audit_failed", "x"),
          notify: async (notice) => {
            notices.push(notice.cause);
            return success(true);
          },
        },
        input,
      );
      expect(result).toEqual(failure("audit_failed", "x"));
      expect(notices).toEqual(["x"]);
      const newState = await readGateState(readyWorkspace.engine, names.newGate, names.network);
      expect(newState.kind).toBe("success");
      if (newState.kind === "success") {
        expect(newState.value.found).toBe(false);
      }
      const listed = await readyWorkspace.exec([
        "curl",
        "--silent",
        "--show-error",
        "--max-time",
        "20",
        "http://listed.test/",
      ]);
      expect(listed.stdout).toContain("destination 80");
      const refused = await readyWorkspace.exec([
        "curl",
        "--silent",
        "--show-error",
        "--max-time",
        "20",
        "--output",
        "/dev/null",
        "--write-out",
        "%{http_code}",
        "http://unlisted.test/",
      ]);
      expect(refused.stdout.trim()).toBe("403");
    } finally {
      await removeNewGate(readyWorkspace, names.newGate);
    }
  });

  test("EGR-56: a controller process that ends is continued by the next one", async () => {
    if (
      destination === undefined ||
      workspace === undefined ||
      targetEngine === undefined ||
      workspaceSubnet === ""
    ) {
      throw new Error("the shared destination and workspace are not ready");
    }
    const readyWorkspace: TestWorkspace = workspace;
    const names = workspaceNames(readyWorkspace.id);
    const oldRules: GateRules = { mode: "allowlist", allow: ["listed.test"] };
    const newRules: GateRules = { mode: "allowlist", allow: ["unlisted.test"] };
    const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-replacement-child-"));
    const script = join(import.meta.dir, "..", "..", "src", "testing", "replacement-child.ts");
    let child: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
    try {
      child = Bun.spawn(
        [
          process.execPath,
          script,
          stateDirectory,
          targetEngine.program,
          readyWorkspace.id,
          workspaceProjectId,
          names.network,
          workspaceSubnet,
          readyWorkspace.images.workspace,
          JSON.stringify(newRules),
          JSON.stringify(oldRules),
        ],
        {
          stdin: "ignore",
          stdout: "pipe",
          stderr: "pipe",
          env: { ...process.env, ...realEnvironment },
        },
      );
      const stderrPromise = new Response(child.stderr).text();
      const disconnects = await killAfterSecondNetworkDisconnect(child);
      await child.exited;
      const stderr = await stderrPromise;
      if (disconnects !== 2) {
        throw new Error(
          `the child ended before the second network disconnect: ${stderr.slice(0, 500)}`,
        );
      }
      expect(disconnects).toBe(2);

      const opened = await openStore({
        stateDirectory,
        kinds: ALL_RECORD_KINDS,
        clock: systemClock,
      });
      if (opened.kind !== "success") {
        throw new Error(`the store did not open: ${opened.kind}`);
      }
      const store = opened.value;
      try {
        const resumed = await resumeReplacement(
          store,
          {
            engine: readyWorkspace.engine,
            clock: systemClock,
            audit: async () => success(true),
            notify: async () => success(true),
          },
          readyWorkspace.id,
        );
        expect(resumed).toEqual(success(true));
      } finally {
        await store.close();
      }

      const gateState = stateOf(
        await readGateState(readyWorkspace.engine, names.gate, names.network),
      );
      expect(gateState.address).toBe(addressAt(workspaceSubnet, 2));
      const newState = await readGateState(readyWorkspace.engine, names.newGate, names.network);
      expect(newState.kind).toBe("success");
      if (newState.kind === "success") {
        expect(newState.value.found).toBe(false);
      }
      const listed = await readyWorkspace.exec([
        "curl",
        "--silent",
        "--show-error",
        "--max-time",
        "20",
        "http://listed.test/",
      ]);
      const unlisted = await readyWorkspace.exec([
        "curl",
        "--silent",
        "--show-error",
        "--max-time",
        "20",
        "http://unlisted.test/",
      ]);
      expect(
        listed.stdout.includes("destination 80") || unlisted.stdout.includes("destination 80"),
      ).toBe(true);
    } finally {
      if (child !== undefined && child.exitCode === null) {
        killProcess(child);
        await child.exited;
      }
      await removeNewGate(readyWorkspace, names.newGate);
      await rm(stateDirectory, { recursive: true, force: true });
    }
  });
});
