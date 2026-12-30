import { createHash } from "node:crypto";
import { writeSync } from "node:fs";
import { hostEngineFacts, openHostEngine } from "../controller/containers/host-engine";
import type { EngineAccess } from "../controller/engine-results/engine";
import { readEngineFacts } from "../controller/hosts/engine-facts";
import { readSystemFacts } from "../controller/hosts/system-facts";
import { startReplacement } from "../controller/network-access/resume-replacement";
import { openStore } from "../controller/store/store";
import { assertNever } from "../shared/bug";
import { systemClock } from "../shared/clock";
import type { GateRules } from "../shared/gate-rules";
import { success } from "../shared/outcome";
import { ALL_RECORD_KINDS } from "../shared/records/all-kinds";
import { realEnvironment } from "./isolation";

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function parseRules(text: string, name: string): GateRules {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail(`${name} is not JSON`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    fail(`${name} is not GateRules`);
  }
  const record = parsed as Record<string, unknown>;
  if (record.mode === "public") {
    return { mode: "public" };
  }
  if (record.mode === "allowlist" && Array.isArray(record.allow)) {
    const allow: string[] = [];
    for (const entry of record.allow) {
      if (typeof entry !== "string") {
        fail(`${name} is not GateRules`);
      }
      allow.push(entry);
    }
    return { mode: "allowlist", allow };
  }
  fail(`${name} is not GateRules`);
}

const args = process.argv.slice(2);
if (args.length !== 9) {
  fail(
    "usage: replacement-child.ts <stateDirectory> <engineProgram> <workspaceId> <projectId> <network> <subnet> <image> <newRulesJson> <oldRulesJson>",
  );
}
const [
  stateDirectory,
  engineProgram,
  workspaceId,
  projectId,
  network,
  subnet,
  image,
  newRulesJson,
  oldRulesJson,
] = args;
if (
  stateDirectory === undefined ||
  engineProgram === undefined ||
  workspaceId === undefined ||
  projectId === undefined ||
  network === undefined ||
  subnet === undefined ||
  image === undefined ||
  newRulesJson === undefined ||
  oldRulesJson === undefined
) {
  fail("the arguments are not complete");
}

const opened = await openStore({
  stateDirectory,
  kinds: ALL_RECORD_KINDS,
  clock: systemClock,
});
if (opened.kind !== "success") {
  fail(`the store did not open: ${opened.kind}`);
}
const store = opened.value;

const kind = engineProgram === "docker" || engineProgram.endsWith("/docker") ? "docker" : "podman";
const access: EngineAccess = {
  kind,
  program: engineProgram,
  route: { kind: "local", env: realEnvironment },
  clock: systemClock,
  observe: (argv) => {
    writeSync(1, `COMMAND ${argv.join(" ")}\n`);
  },
};

const engineFacts = await readEngineFacts(access);
switch (engineFacts.kind) {
  case "success":
    break;
  case "failure":
    fail(`the engine facts are not known: ${engineFacts.message}`);
    break;
  case "unknown":
    fail(`the engine facts are not known: ${engineFacts.message}`);
    break;
  default:
    assertNever(engineFacts);
}
const systemFacts = await readSystemFacts(access.route, access.clock);
switch (systemFacts.kind) {
  case "success":
    break;
  case "failure":
    fail(`the system facts are not known: ${systemFacts.message}`);
    break;
  case "unknown":
    fail(`the system facts are not known: ${systemFacts.message}`);
    break;
  default:
    assertNever(systemFacts);
}
const facts = hostEngineFacts(engineFacts.value, systemFacts.value);
switch (facts.kind) {
  case "success":
    break;
  case "failure":
    fail(`the host engine facts are not known: ${facts.message}`);
    break;
  case "unknown":
    fail(`the host engine facts are not known: ${facts.message}`);
    break;
  default:
    assertNever(facts);
}
const engine = openHostEngine(access, facts.value);

const operationId = createHash("sha256").update(workspaceId).digest("hex").slice(0, 32);
const result = await startReplacement(
  store,
  {
    engine,
    audit: async () => success(true),
    clock: systemClock,
    notify: async () => success(true),
  },
  operationId,
  {
    workspaceId,
    projectId,
    network,
    subnet,
    image,
    newRules: parseRules(newRulesJson, "newRules"),
    oldRules: parseRules(oldRulesJson, "oldRules"),
  },
);
await store.close();
if (result.kind !== "success") {
  fail(`${result.kind}: ${result.message}`);
}
