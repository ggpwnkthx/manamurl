import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HostEngine } from "../../src/controller/containers/host-engine";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { selectNetworkMode } from "../../src/controller/network-access/network-mode";
import { addressAt } from "../../src/controller/network-access/workspace-network";
import { assertNever } from "../../src/shared/bug";
import { systemClock } from "../../src/shared/clock";
import type { Outcome } from "../../src/shared/outcome";
import type { E2eTarget } from "../../src/testing/e2e-target";
import { startTestDestination, type TestDestination } from "../../src/testing/test-destination";
import {
  startTestWorkspace,
  type TestChange,
  type TestWorkspace,
} from "../../src/testing/workspace-target";

type DemoState = {
  target: E2eTarget;
  home: string;
  workspaces: TestWorkspace[];
  destination?: TestDestination;
};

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

async function startWorkspace(
  state: DemoState,
  change: TestChange,
): Promise<TestWorkspace | undefined> {
  const started = await startTestWorkspace(state.target, change);
  state.workspaces.push(started.workspace);
  switch (started.result.kind) {
    case "success":
      return started.workspace;
    case "failure":
    case "unknown":
      console.error(outcomeMessage(started.result));
      return undefined;
    default:
      return assertNever(started.result);
  }
}

async function proxytunnel(workspace: TestWorkspace, url: string): Promise<string> {
  const result = await workspace.exec([
    "curl",
    "--silent",
    "--show-error",
    "--max-time",
    "20",
    "--proxytunnel",
    "--output",
    "/dev/null",
    "--write-out",
    "%{http_connect}",
    url,
  ]);
  console.log(`proxytunnel ${url}: ${result.stdout.trim()}`);
  return result.stdout.trim();
}

async function proxytunnelBody(workspace: TestWorkspace, url: string): Promise<string> {
  const result = await workspace.exec([
    "curl",
    "--silent",
    "--show-error",
    "--max-time",
    "20",
    "--proxytunnel",
    url,
  ]);
  const text = result.stdout.trim();
  console.log(`proxytunnel ${url}: ${text}`);
  return text;
}

async function directRequest(workspace: TestWorkspace, url: string): Promise<string> {
  const result = await workspace.exec([
    "curl",
    "--silent",
    "--show-error",
    "--noproxy",
    "*",
    "--connect-timeout",
    "5",
    url,
  ]);
  console.log(`direct ${url}: exit ${result.exitCode} ${result.stdout.trim()}`);
  return result.stdout.trim();
}

async function gateLogLines(engine: HostEngine, gateName: string): Promise<string[]> {
  const result = await engine.read(["logs", gateName]);
  switch (result.kind) {
    case "failure":
    case "unknown":
      throw new Error(result.message);
    case "success":
      return result.value.stdout.split(/\r?\n/).filter((line) => line.trim().length > 0);
    default:
      return assertNever(result);
  }
}

function hasReason(line: string): boolean {
  try {
    const parsed = JSON.parse(line) as { reason?: unknown };
    return typeof parsed.reason === "string" && parsed.reason.length > 0;
  } catch {
    return false;
  }
}

function reasonCount(lines: readonly string[]): number {
  return lines.filter(hasReason).length;
}

async function cleanUp(state: DemoState): Promise<void> {
  for (const workspace of [...state.workspaces].reverse()) {
    try {
      await workspace.cleanup();
    } catch (error) {
      console.error(`cleanup: ${errorMessage(error)}`);
      process.exitCode = 1;
    }
  }
  if (state.destination !== undefined) {
    try {
      await state.destination.cleanup();
    } catch (error) {
      console.error(`cleanup: ${errorMessage(error)}`);
      process.exitCode = 1;
    }
  }
  rmSync(state.home, { recursive: true, force: true });
}

async function main(): Promise<void> {
  const home = mkdtempSync(join(tmpdir(), "manamurl-demo-m2-s3-"));
  const runId = makeRunId();
  const target: E2eTarget = {
    name: "podman@local",
    engine: {
      kind: "podman",
      program: "podman",
      route: { kind: "local" },
      clock: systemClock,
    },
    home,
    settings: {},
    runId,
    async cleanup() {},
  };
  const state: DemoState = { target, home, workspaces: [] };
  let passed = false;
  try {
    const destination = await startTestDestination(target);
    state.destination = destination;

    const publicStarted = await startTestWorkspace(target, {
      network: { mode: "public", rules: { mode: "public" } },
    });
    const publicWorkspace = publicStarted.workspace;
    state.workspaces.push(publicWorkspace);
    switch (publicStarted.result.kind) {
      case "success":
        break;
      case "failure":
      case "unknown":
        console.error(outcomeMessage(publicStarted.result));
        process.exitCode = 1;
        return;
      default:
        return assertNever(publicStarted.result);
    }
    const audit = publicStarted.audits[0];
    if (audit === undefined || audit.containers.length !== 2) {
      console.error("STEP 1: the startup did not audit two containers");
      process.exitCode = 1;
      return;
    }
    const subnet = await subnetOf(publicWorkspace);
    const gateAddress = addressAt(subnet, 2);
    console.log(`subnet ${subnet}`);
    console.log(`gate ${gateAddress}`);
    for (const container of audit.containers) {
      console.log(`audited container ${container.name} (${container.role})`);
    }
    await destination.attach(workspaceNames(publicWorkspace.id).gate);

    console.log("STEP 1 OK: the public workspace has a subnet and a gate");
    if (!(await runStep2(publicWorkspace))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 2 OK: the gate lets the listed host in and refuses port 25 and metadata");
    if (!(await runStep3(publicWorkspace, destination.address))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 3 OK: the public workspace has no direct route");
    const allowlist = await runStep4(state, destination);
    if (allowlist === undefined) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 4 OK: the allowlist lets only the listed host in");
    if (!(await runStep5(state, destination))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 5 OK: the open workspace has a direct route");
    if (!(await runStep6(publicWorkspace, allowlist))) {
      process.exitCode = 1;
      return;
    }
    console.log("STEP 6 OK: the two gates logged their refusals");
    console.log("M2-S3 DEMO PASSED");
    passed = true;
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  } finally {
    await cleanUp(state);
    if (!passed && process.exitCode === undefined) {
      process.exitCode = 1;
    }
  }
}

async function runStep2(workspace: TestWorkspace): Promise<boolean> {
  const listed443 = await proxytunnelBody(workspace, "http://listed.test:443/");
  if (!listed443.includes("destination 443")) {
    console.error("STEP 2: listed.test:443 did not answer destination 443");
    return false;
  }
  const listed25 = await proxytunnel(workspace, "http://listed.test:25/");
  if (listed25 !== "403") {
    console.error("STEP 2: listed.test:25 did not answer 403");
    return false;
  }
  const metadata = await proxytunnel(workspace, "http://169.254.169.254:80/");
  if (metadata !== "403") {
    console.error("STEP 2: 169.254.169.254:80 did not answer 403");
    return false;
  }
  return true;
}

async function runStep3(workspace: TestWorkspace, destinationAddress: string): Promise<boolean> {
  const result = await workspace.exec([
    "curl",
    "--silent",
    "--show-error",
    "--noproxy",
    "*",
    "--connect-timeout",
    "5",
    `http://${destinationAddress}/`,
  ]);
  console.log(`direct request exit code ${result.exitCode}`);
  if (result.exitCode !== 7) {
    console.error(`STEP 3: direct request exit code is ${result.exitCode} and not 7`);
    return false;
  }
  return true;
}

async function runStep4(
  state: DemoState,
  destination: TestDestination,
): Promise<TestWorkspace | undefined> {
  const workspace = await startWorkspace(state, {
    network: { mode: "allowlist", rules: { mode: "allowlist", allow: ["listed.test"] } },
  });
  if (workspace === undefined) {
    return undefined;
  }
  await destination.attach(workspaceNames(workspace.id).gate);
  const listed = await proxytunnelBody(workspace, "http://listed.test:443/");
  if (!listed.includes("destination 443")) {
    console.error("STEP 4: listed.test:443 did not answer destination 443");
    return undefined;
  }
  const unlisted = await proxytunnel(workspace, "http://unlisted.test:443/");
  if (unlisted !== "403") {
    console.error("STEP 4: unlisted.test:443 did not answer 403");
    return undefined;
  }
  return workspace;
}

async function runStep5(state: DemoState, destination: TestDestination): Promise<boolean> {
  const workspace = await startWorkspace(state, { network: { mode: "open" } });
  if (workspace === undefined) {
    return false;
  }
  await destination.attach(workspace.name);
  const body = await directRequest(workspace, `http://${destination.address}/`);
  if (!body.includes("destination 80")) {
    console.error("STEP 5: the open workspace did not reach destination 80");
    return false;
  }
  const routes = await workspace.exec(["cat", "/proc/net/route"]);
  console.log(`routes exit ${routes.exitCode}\n${routes.stdout.trimEnd()}`);
  if (routes.exitCode !== 0) {
    console.error(`STEP 5: cat /proc/net/route exited with ${routes.exitCode}`);
    return false;
  }
  const hasDefaultRoute = routes.stdout
    .split(/\r?\n/)
    .some((line) => line.split(/\s+/)[1] === "00000000");
  if (!hasDefaultRoute) {
    console.error("STEP 5: the open workspace has no default route");
    return false;
  }
  const selected = selectNetworkMode({
    workspace: { mode: "open", selectedBy: "agent" },
  });
  if (selected.kind !== "failure") {
    console.error("STEP 5: selectNetworkMode accepted open from an agent");
    return false;
  }
  console.log(selected.message);
  if (selected.reason !== "open_not_selected") {
    console.error(`STEP 5: selectNetworkMode gave ${selected.reason}`);
    return false;
  }
  return true;
}

async function runStep6(
  publicWorkspace: TestWorkspace,
  allowlist: TestWorkspace,
): Promise<boolean> {
  const publicGate = workspaceNames(publicWorkspace.id).gate;
  const allowlistGate = workspaceNames(allowlist.id).gate;
  let reasons = 0;
  for (const [engine, gateName] of [
    [publicWorkspace.engine, publicGate],
    [allowlist.engine, allowlistGate],
  ] as const) {
    const lines = await gateLogLines(engine, gateName);
    for (const line of lines) {
      console.log(line);
    }
    reasons += reasonCount(lines);
  }
  if (reasons !== 3) {
    console.error(`STEP 6: expected 3 log lines with a reason, saw ${reasons}`);
    return false;
  }
  return true;
}

await main();
