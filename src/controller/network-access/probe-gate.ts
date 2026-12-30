import { assertNever } from "../../shared/bug";
import { type Found, failure, found, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostEngine } from "../containers/host-engine";

export type GateState = {
  running: boolean;
  address: string | undefined;
  rules: string | undefined;
  labels: Record<string, string>;
};

const RULES_PREFIX = "MANAMURL_GATE_RULES=";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isGateRules(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }
  if (value.mode === "public") {
    return Object.keys(value).length === 1;
  }
  if (value.mode === "allowlist") {
    return (
      Object.keys(value).length === 2 &&
      Array.isArray(value.allow) &&
      value.allow.every((entry) => typeof entry === "string")
    );
  }
  return false;
}

function readLabels(config: unknown): Record<string, string> {
  if (!isRecord(config) || !isRecord(config.Labels)) {
    return {};
  }
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(config.Labels)) {
    if (typeof value === "string") {
      labels[key] = value;
    }
  }
  return labels;
}

function readRules(config: unknown): Outcome<string, string> {
  if (!isRecord(config) || !Array.isArray(config.Env)) {
    return failure("bad_answer", "the gate has no MANAMURL_GATE_RULES value");
  }
  const entry = config.Env.find(
    (item): item is string => typeof item === "string" && item.startsWith(RULES_PREFIX),
  );
  if (entry === undefined) {
    return failure("bad_answer", "the gate has no MANAMURL_GATE_RULES value");
  }
  const rulesText = entry.slice(RULES_PREFIX.length);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rulesText);
  } catch {
    return failure("bad_answer", "the gate MANAMURL_GATE_RULES value is not JSON");
  }
  if (!isGateRules(parsed)) {
    return failure("bad_answer", "the gate MANAMURL_GATE_RULES value is not GateRules");
  }
  return success(rulesText);
}

function readAddress(report: Record<string, unknown>, network: string): string | undefined {
  const settings = report.NetworkSettings;
  if (!isRecord(settings) || !isRecord(settings.Networks)) {
    return undefined;
  }
  const entry = settings.Networks[network];
  if (!isRecord(entry) || typeof entry.IPAddress !== "string" || entry.IPAddress.length === 0) {
    return undefined;
  }
  return entry.IPAddress;
}

function readGateReport(gate: string, raw: unknown, network: string): Outcome<GateState, string> {
  if (!isRecord(raw)) {
    return failure("bad_answer", `${gate}: the inspect report is not readable`);
  }
  const rules = readRules(raw.Config);
  switch (rules.kind) {
    case "failure":
      return failure(rules.reason, rules.message);
    case "unknown":
      return rules;
    case "success":
      break;
    default:
      return assertNever(rules);
  }
  const state = raw.State;
  const running = isRecord(state) && state.Running === true;
  return success({
    running,
    address: readAddress(raw, network),
    rules: rules.value,
    labels: readLabels(raw.Config),
  });
}

export async function readGateState(
  engine: HostEngine,
  gate: string,
  network: string,
): Promise<Outcome<Found<GateState>, string>> {
  const inspected = await engine.inspect("container", gate);
  switch (inspected.kind) {
    case "failure":
      return failure(inspected.reason, inspected.message, inspected.externalText);
    case "unknown":
      return unknown(inspected.cause, inspected.message, inspected.externalText);
    case "success": {
      if (!inspected.value.found) {
        return success(ABSENT_FOUND);
      }
      const parsed = readGateReport(gate, inspected.value.item, network);
      switch (parsed.kind) {
        case "failure":
          return failure(parsed.reason, parsed.message);
        case "unknown":
          return unknown(parsed.cause, parsed.message, parsed.externalText);
        case "success":
          return success(found(parsed.value));
        default:
          return assertNever(parsed);
      }
    }
    default:
      return assertNever(inspected);
  }
}

const ABSENT_FOUND: Found<GateState> = { found: false };

export async function probeGate(
  engine: HostEngine,
  gate: string,
  network: string,
  address: string,
): Promise<Outcome<true, "no_answer">> {
  const read = await readGateState(engine, gate, network);
  switch (read.kind) {
    case "failure":
      return failure(read.reason as "no_answer", read.message, read.externalText);
    case "unknown":
      return unknown(read.cause, read.message, read.externalText);
    case "success": {
      if (!read.value.found) {
        return failure("no_answer", "the gate is absent");
      }
      const state = read.value.item;
      if (!state.running) {
        return failure("no_answer", "the gate does not run");
      }
      if (state.address === undefined || state.address !== address) {
        return failure("no_answer", "the gate does not have its address");
      }
      break;
    }
    default:
      return assertNever(read);
  }
  const ran = await engine.run(["exec", gate, "/opt/manamurl/bin/manamurl", "gate-check", address]);
  switch (ran.kind) {
    case "failure":
    case "unknown":
      return ran;
    case "success": {
      const result = ran.value;
      if (result.exitCode === 0) {
        return success(true);
      }
      if (result.exitCode === 1) {
        return failure("no_answer", result.stdout.trim());
      }
      return unknown("no_answer", result.stderr.trim());
    }
    default:
      return assertNever(ran);
  }
}
