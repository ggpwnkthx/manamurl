import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAudit } from "../../src/controller/containers/audit";
import type { HostEngine } from "../../src/controller/containers/host-engine";
import type { Audit } from "../../src/controller/containers/startup-sequence";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import {
  type GateNotice,
  type ReplacementDeps,
  type ReplacementInput,
  replaceGate,
} from "../../src/controller/network-access/gate-replacement";
import {
  checkRoute,
  type RouteState,
  repairGate,
  updateNetworkFault,
} from "../../src/controller/network-access/network-fault";
import { addressAt } from "../../src/controller/network-access/workspace-network";
import { openStore, type Store } from "../../src/controller/store/store";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import type { GateRules } from "../../src/shared/gate-rules";
import { failure, type Outcome, success } from "../../src/shared/outcome";
import { ALL_RECORD_KINDS } from "../../src/shared/records/all-kinds";
import { type WorkspaceRecord, workspaceKind } from "../../src/shared/records/projects";
import type { E2eTarget } from "../../src/testing/e2e-target";
import { startTestDestination, type TestDestination } from "../../src/testing/test-destination";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function makeRunId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function outcomeMessage(result: Outcome<unknown, string>): string {
  switch (result.kind) {
    case "success":
      return "";
    case "failure":
      return result.message;
    case "unknown":
      return `not known: ${result.message}`;
    default:
      return assertNever(result);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function labelOf(item: unknown, key: string): string | undefined {
  if (!isRecord(item)) {
    return undefined;
  }
  const candidates: unknown[] = [item.labels, item.Labels];
  const config = item.Config;
  if (isRecord(config)) {
    candidates.push(config.Labels, config.labels);
  }
  for (const candidate of candidates) {
    if (!isRecord(candidate)) {
      continue;
    }
    const value = candidate[key];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

function idOf(item: unknown): string | undefined {
  if (!isRecord(item)) {
    return undefined;
  }
  for (const key of ["Id", "ID", "id"]) {
    const value = item[key];
    if (typeof value === "string" && value.length > 0) {
      return value;
    }
  }
  return undefined;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    systemClock.after(ms, () => resolve());
  });
}

async function subnetOf(engine: HostEngine, network: string): Promise<string> {
  const inspected = await engine.inspect("network", network);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      throw new Error(inspected.message);
    case "success": {
      if (!inspected.value.found) {
        throw new Error(`the network ${network} does not exist`);
      }
      const subnet = labelOf(inspected.value.item, "manamurl.subnet");
      if (subnet === undefined) {
        throw new Error(`the network ${network} has no subnet label`);
      }
      return subnet;
    }
    default:
      return assertNever(inspected);
  }
}

async function networkIdOf(engine: HostEngine, network: string): Promise<string | undefined> {
  const inspected = await engine.inspect("network", network);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      throw new Error(inspected.message);
    case "success":
      if (!inspected.value.found) {
        return undefined;
      }
      return idOf(inspected.value.item);
    default:
      return assertNever(inspected);
  }
}

async function fetchBody(workspace: TestWorkspace, url: string): Promise<string> {
  const result = await workspace.exec([
    "curl",
    "--silent",
    "--show-error",
    "--max-time",
    "20",
    url,
  ]);
  const text = result.stdout.trim();
  console.log(`${url}: ${text}`);
  return text;
}

async function fetchStatus(workspace: TestWorkspace, url: string): Promise<string> {
  const result = await workspace.exec([
    "curl",
    "--silent",
    "--show-error",
    "--max-time",
    "20",
    "--output",
    "/dev/null",
    "--write-out",
    "%{http_code}",
    url,
  ]);
  const text = result.stdout.trim();
  console.log(`${url}: ${text}`);
  return text;
}

async function removeNewGate(workspace: TestWorkspace, workspaceId: string): Promise<void> {
  const names = workspaceNames(workspaceId);
  const inspected = await workspace.engine.inspect("container", names.newGate);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      throw new Error(inspected.message);
    case "success": {
      if (!inspected.value.found) {
        return;
      }
      if (labelOf(inspected.value.item, "manamurl.workspace") !== workspaceId) {
        return;
      }
      const removed = await workspace.engine.change(["rm", "--force", names.newGate]);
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
    default:
      return assertNever(inspected);
  }
}

function failStep(step: number, message: string): void {
  console.error(`STEP ${step}: ${message}`);
  process.exitCode = 1;
}

async function main(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s4-"));
  const runId = makeRunId();
  const target: E2eTarget = {
    name: "podman@local",
    engine: {
      kind: "podman",
      program: "podman",
      route: { kind: "local" },
      clock: systemClock,
      observe: (argv) => {
        console.log(`engine ${argv.join(" ")}`);
      },
    },
    home,
    settings: {},
    runId,
    async cleanup() {},
  };
  const projectId = `${target.runId}aaaa`;
  const oldRules: GateRules = { mode: "allowlist", allow: ["listed.test"] };
  const newRules: GateRules = { mode: "allowlist", allow: ["unlisted.test"] };
  let store: Store | undefined;
  let workspace: TestWorkspace | undefined;
  let destination: TestDestination | undefined;
  let passed = false;
  try {
    const opened = await openStore({
      stateDirectory: home,
      kinds: ALL_RECORD_KINDS,
      clock: systemClock,
    });
    switch (opened.kind) {
      case "success":
        store = opened.value;
        break;
      case "failure":
      case "unknown":
        console.error(`store: ${outcomeMessage(opened)}`);
        process.exitCode = 1;
        return;
      default:
        return assertNever(opened);
    }
    const openedStore = opened.value;

    destination = await startTestDestination(target);
    const currentDestination = destination;
    workspace = await makeTestWorkspace(target, {
      projectId,
      network: { mode: "allowlist", rules: oldRules },
    });
    const currentWorkspace = workspace;
    const names = workspaceNames(currentWorkspace.id);
    const subnet = await subnetOf(currentWorkspace.engine, names.network);
    const gateAddress = addressAt(subnet, 2);
    const routeInput = { gate: names.gate, network: names.network, address: gateAddress };

    await currentDestination.attach(names.gate);
    const listedAllowed = await fetchBody(currentWorkspace, "http://listed.test/");
    if (!listedAllowed.includes("destination 80")) {
      failStep(1, "listed.test did not reach destination 80");
      return;
    }
    const unlistedRefused = await fetchStatus(currentWorkspace, "http://unlisted.test/");
    if (unlistedRefused !== "403") {
      failStep(1, `unlisted.test gave ${unlistedRefused} and not 403`);
      return;
    }
    console.log("STEP 1 OK: the allowlist gate lets listed.test in and refuses unlisted.test");

    const realAudit = createAudit({
      engine: currentWorkspace.engine,
      kernelReport: async () => failure("refused", "not used"),
      clock: systemClock,
      record: async () => success(true),
      requireWorkspace: false,
    });
    const audit: Audit = async (targets) => {
      for (const entry of targets) {
        await currentDestination.attach(entry.name);
      }
      return await realAudit(targets);
    };
    const input: ReplacementInput = {
      workspaceId: currentWorkspace.id,
      projectId,
      network: names.network,
      subnet,
      image: currentWorkspace.images.workspace,
      newRules,
      oldRules,
    };

    const replaced = await replaceGate(
      {
        engine: currentWorkspace.engine,
        audit,
        clock: systemClock,
        notify: async (notice) => {
          console.log(`notice ${JSON.stringify(notice)}`);
          return success(true);
        },
      },
      input,
    );
    if (replaced.kind !== "success") {
      failStep(2, `replaceGate failed: ${outcomeMessage(replaced)}`);
      return;
    }
    const listedAfter = await fetchStatus(currentWorkspace, "http://listed.test/");
    if (listedAfter !== "403") {
      failStep(2, `listed.test gave ${listedAfter} and not 403`);
      return;
    }
    const unlistedAfter = await fetchBody(currentWorkspace, "http://unlisted.test/");
    if (!unlistedAfter.includes("destination 80")) {
      failStep(2, "unlisted.test did not reach destination 80");
      return;
    }
    console.log("STEP 2 OK: the new gate applies the new rules at the same address");

    let notice: GateNotice | undefined;
    const failedDeps: ReplacementDeps = {
      engine: currentWorkspace.engine,
      audit,
      clock: systemClock,
      notify: async (value) => {
        notice = value;
        console.log(`notice ${JSON.stringify(value)}`);
        return success(true);
      },
    };
    const failed = await replaceGate(failedDeps, {
      ...input,
      image: "localhost/manamurl/absent:0",
      oldRules: newRules,
    });
    if (failed.kind === "success") {
      failStep(3, "the replacement with an absent image succeeded");
      return;
    }
    if (notice === undefined) {
      failStep(3, "the failed replacement gave no notice");
      return;
    }
    if (JSON.stringify(notice.rulesInEffect) !== JSON.stringify(newRules)) {
      failStep(
        3,
        `rulesInEffect is ${JSON.stringify(notice.rulesInEffect)} and not ${JSON.stringify(newRules)}`,
      );
      return;
    }
    const stillAllowed = await fetchBody(currentWorkspace, "http://unlisted.test/");
    if (!stillAllowed.includes("destination 80")) {
      failStep(3, "unlisted.test did not reach destination 80 after the failed replacement");
      return;
    }
    console.log("STEP 3 OK: a failed replacement keeps the rules in effect");

    const record: WorkspaceRecord = {
      id: currentWorkspace.id,
      name: currentWorkspace.name,
      projectId,
      hostId: "local",
      state: "running",
      role: "independent",
      agentStartMark: "none",
      branch: "main",
      baseCommit: "0000000000000000000000000000000000000000",
      startSettings: {},
      archived: false,
      pinned: false,
    };
    const put = await openedStore.put(workspaceKind, record);
    if (put.kind !== "success") {
      failStep(4, `the workspace record was not saved: ${outcomeMessage(put)}`);
      return;
    }
    const stopped = await currentWorkspace.engine.change(["stop", names.gate]);
    if (stopped.kind !== "success") {
      failStep(4, `the gate did not stop: ${outcomeMessage(stopped)}`);
      return;
    }
    const route = await checkRoute(currentWorkspace.engine, routeInput);
    const recordedFault = await updateNetworkFault(openedStore, currentWorkspace.id, route);
    if (recordedFault.kind !== "success") {
      failStep(4, `the network fault was not saved: ${outcomeMessage(recordedFault)}`);
      return;
    }
    const stored = openedStore.get(workspaceKind, [currentWorkspace.id]);
    if (!stored.found) {
      failStep(4, "the workspace record is absent");
      return;
    }
    const faultCause = stored.item.networkFault?.cause;
    console.log(`state ${stored.item.state}`);
    console.log(`fault ${faultCause ?? "none"}`);
    if (stored.item.state !== "running") {
      failStep(4, `the workspace state is ${stored.item.state} and not running`);
      return;
    }
    if (route.kind !== "success" || !route.value.fault) {
      failStep(4, "checkRoute gave no fault for a stopped gate");
      return;
    }
    if (faultCause !== route.value.cause) {
      failStep(4, `the stored fault cause is ${String(faultCause)} and not ${route.value.cause}`);
      return;
    }

    const repaired = await repairGate(currentWorkspace.engine, {
      name: names.gate,
      network: names.network,
      subnet,
      offset: 2,
      image: currentWorkspace.images.workspace,
      rules: newRules,
      labels: {
        "manamurl.managed": "1",
        "manamurl.workspace": currentWorkspace.id,
        "manamurl.project": projectId,
        "manamurl.role": "egress",
      },
    });
    if (repaired.kind !== "success") {
      failStep(4, `the gate was not repaired: ${outcomeMessage(repaired)}`);
      return;
    }
    const deadline = systemClock.now() + 10_000;
    let healthy: Outcome<RouteState, never> = await checkRoute(currentWorkspace.engine, routeInput);
    while (
      systemClock.now() < deadline &&
      !(healthy.kind === "success" && healthy.value.fault === false)
    ) {
      await wait(250);
      healthy = await checkRoute(currentWorkspace.engine, routeInput);
    }
    if (!(healthy.kind === "success" && healthy.value.fault === false)) {
      failStep(4, `the repaired gate gave no healthy route: ${outcomeMessage(healthy)}`);
      return;
    }
    const clearedFault = await updateNetworkFault(openedStore, currentWorkspace.id, healthy);
    if (clearedFault.kind !== "success") {
      failStep(4, `the fault was not cleared: ${outcomeMessage(clearedFault)}`);
      return;
    }
    const storedAfter = openedStore.get(workspaceKind, [currentWorkspace.id]);
    if (!storedAfter.found) {
      failStep(4, "the workspace record is absent after the repair");
      return;
    }
    console.log(`state ${storedAfter.item.state}`);
    console.log(`fault ${storedAfter.item.networkFault?.cause ?? "none"}`);
    if (storedAfter.item.state !== "running") {
      failStep(4, `the workspace state is ${storedAfter.item.state} and not running`);
      return;
    }
    if (storedAfter.item.networkFault !== undefined) {
      failStep(4, `the workspace still has the fault ${storedAfter.item.networkFault.cause}`);
      return;
    }
    console.log("STEP 4 OK: a stopped gate is a fault and its repair ends the fault");

    const beforeId = await networkIdOf(currentWorkspace.engine, names.network);
    console.log(`network id before ${String(beforeId)}`);
    await currentWorkspace.replace();
    const afterId = await networkIdOf(currentWorkspace.engine, names.network);
    console.log(`network id after ${String(afterId)}`);
    if (beforeId === undefined || afterId === undefined || beforeId !== afterId) {
      failStep(5, `the network id changed from ${String(beforeId)} to ${String(afterId)}`);
      return;
    }
    console.log("STEP 5 OK: a restarted workspace uses its network again");
    console.log("M2-S4 DEMO PASSED");
    passed = true;
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  } finally {
    if (store !== undefined) {
      try {
        await store.close();
      } catch (error) {
        console.error(`store close: ${errorMessage(error)}`);
        process.exitCode = 1;
      }
    }
    if (workspace !== undefined) {
      const finishedWorkspace = workspace;
      try {
        await removeNewGate(finishedWorkspace, finishedWorkspace.id);
      } catch (error) {
        console.error(`newGate cleanup: ${errorMessage(error)}`);
        process.exitCode = 1;
      }
      try {
        await finishedWorkspace.cleanup();
      } catch (error) {
        console.error(`workspace cleanup: ${errorMessage(error)}`);
        process.exitCode = 1;
      }
    }
    if (destination !== undefined) {
      try {
        await destination.cleanup();
      } catch (error) {
        console.error(`destination cleanup: ${errorMessage(error)}`);
        process.exitCode = 1;
      }
    }
    rmSync(home, { recursive: true, force: true });
    if (!passed && process.exitCode === undefined) {
      process.exitCode = 1;
    }
  }
}

await main();
