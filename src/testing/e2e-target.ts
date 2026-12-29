import { afterAll, beforeAll, describe, setDefaultTimeout } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeObject } from "../controller/engine-results/end-object";
import type { EngineAccess } from "../controller/engine-results/engine";
import { readEngine } from "../controller/engine-results/engine";
import type { EngineObject } from "../controller/engine-results/objects";
import { Bug } from "../shared/bug";
import { systemClock } from "../shared/clock";
import { failure, type Outcome, success } from "../shared/outcome";
import { realEnvironment } from "./isolation";
import { testConfiguration } from "./test-configuration";

const TEST_TIME_LIMIT_MS = 300000;
const E2E_TARGET_ENV = "MANAMURL_E2E_HOSTS";
const DEFAULT_TARGET = "podman@local";

const LOCAL_TARGET = /^(podman|docker)@local$/;
const SSH_TARGET = /^(podman|docker)@ssh:\/\/([^@\s]+)@([^:@\s]+)(?::(\d+))?$/;

export type TestTarget = {
  name: string;
  engine: "podman" | "docker";
  ssh?: { target: string; port?: number };
};

export type E2eTarget = {
  name: string;
  engine: EngineAccess;
  home: string;
  settings: Record<string, unknown>;
  runId: string;
  cleanup(): Promise<void>;
};

function parseEntry(entry: string): TestTarget | undefined {
  const local = LOCAL_TARGET.exec(entry);
  if (local !== null) {
    const engine = local[1];
    if (engine === "podman" || engine === "docker") {
      return { name: entry, engine };
    }
  }
  const ssh = SSH_TARGET.exec(entry);
  if (ssh !== null) {
    const engine = ssh[1];
    const user = ssh[2];
    const host = ssh[3];
    const portText = ssh[4];
    if ((engine === "podman" || engine === "docker") && user !== undefined && host !== undefined) {
      if (portText === undefined) {
        return { name: entry, engine, ssh: { target: `${user}@${host}` } };
      }
      const port = Number(portText);
      if (Number.isInteger(port) && port >= 1 && port <= 65535) {
        return { name: entry, engine, ssh: { target: `${user}@${host}`, port } };
      }
    }
  }
  return undefined;
}

export function parseTestTargets(text: string | undefined): Outcome<TestTarget[], "not_valid"> {
  if (text === undefined || text.trim() === "") {
    return success([{ name: DEFAULT_TARGET, engine: "podman" }]);
  }
  const targets: TestTarget[] = [];
  for (const rawEntry of text.split(",")) {
    const entry = rawEntry.trim();
    const parsed = parseEntry(entry);
    if (parsed === undefined) {
      return failure("not_valid", `${entry} is not a test target.`);
    }
    targets.push(parsed);
  }
  return success(targets);
}

function makeRunId(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

const OPTIONS_WITH_VALUE = new Set([
  "name",
  "label",
  "l",
  "opt",
  "o",
  "driver",
  "d",
  "subnet",
  "gateway",
  "ip-range",
  "ipam-driver",
  "label-file",
  "config",
  "config-from-file",
]);

function optionValue(args: readonly string[], option: string): string | undefined {
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === undefined) {
      continue;
    }
    if (arg === option) {
      const value = args[index + 1];
      if (value !== undefined && !value.startsWith("-")) {
        return value;
      }
    } else if (arg.startsWith(`${option}=`)) {
      const value = arg.slice(option.length + 1);
      if (value.length > 0) {
        return value;
      }
    }
  }
  return undefined;
}

function positionalArgument(args: readonly string[]): string | undefined {
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === undefined) {
      continue;
    }
    if (arg === "--") {
      return args[index + 1];
    }
    if (arg.startsWith("--")) {
      if (arg.includes("=")) {
        continue;
      }
      if (OPTIONS_WITH_VALUE.has(arg.slice(2))) {
        index++;
      }
      continue;
    }
    if (arg.startsWith("-")) {
      const short = arg.slice(1);
      if (short.length === 1 && OPTIONS_WITH_VALUE.has(short)) {
        index++;
      }
      continue;
    }
    return arg;
  }
  return undefined;
}

function createdObject(args: readonly string[]): EngineObject | undefined {
  let commandIndex = 0;
  if (args[0] === "container" && (args[1] === "create" || args[1] === "run")) {
    commandIndex = 1;
  }
  const command = args[commandIndex];
  if (command === "create" || command === "run") {
    const name = optionValue(args.slice(commandIndex + 1), "--name");
    if (name === undefined) {
      return undefined;
    }
    return { kind: "container", name };
  }
  const subcommand = args[commandIndex + 1];
  if ((command === "volume" || command === "network") && subcommand === "create") {
    const rest = args.slice(commandIndex + 2);
    const name = optionValue(rest, "--name") ?? positionalArgument(rest);
    if (name === undefined) {
      return undefined;
    }
    return { kind: command, name };
  }
  return undefined;
}

function objectsFromObserved(commands: readonly (readonly string[])[]): EngineObject[] {
  const objects: EngineObject[] = [];
  const seen = new Set<string>();
  for (let index = commands.length - 1; index >= 0; index--) {
    const command = commands[index];
    if (command === undefined) {
      continue;
    }
    const object = createdObject(command);
    if (object === undefined || object.name === "manamurl-host") {
      continue;
    }
    const key = `${object.kind}:${object.name}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    objects.push(object);
  }
  return objects;
}

function configuredSettings(): Record<string, unknown> {
  const settings: Record<string, unknown> = {
    modelCatalog: testConfiguration.modelCatalog,
    defaultSkillRepos: testConfiguration.defaultSkillRepos,
  };
  const text = process.env.MANAMURL_E2E_CONFIG;
  if (text === undefined || text === "") {
    return settings;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Bug("MANAMURL_E2E_CONFIG is not a JSON object.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Bug("MANAMURL_E2E_CONFIG is not a JSON object.");
  }
  return { ...settings, ...(parsed as Record<string, unknown>) };
}

export async function openE2eTarget(name: string): Promise<E2eTarget> {
  if (name.trim() === "") {
    throw new Bug(`invalid test target: ${name}`);
  }
  const parsed = parseTestTargets(name);
  if (parsed.kind !== "success" || parsed.value.length !== 1) {
    throw new Bug(`invalid test target: ${name}`);
  }
  const target = parsed.value[0];
  if (target === undefined) {
    throw new Bug(`invalid test target: ${name}`);
  }
  if (target.ssh !== undefined) {
    throw new Bug("the SSH test target needs M3-S13");
  }

  const observedCommands: string[][] = [];
  const engine: EngineAccess = {
    kind: target.engine,
    program: target.engine,
    route: { kind: "local", env: realEnvironment },
    clock: systemClock,
    observe: (argv) => {
      observedCommands.push([...argv.slice(1)]);
    },
  };

  const version = await readEngine(engine, { args: ["version"] });
  if (version.kind !== "success" || !version.value.found) {
    const detail = version.kind === "success" ? "the engine gave no answer" : version.message;
    throw new Bug(`the test target ${target.name} did not answer: ${detail}`);
  }

  const home = mkdtempSync(join(tmpdir(), "manamurl-e2e-"));
  let cleaned = false;
  const cleanup = async (): Promise<void> => {
    if (cleaned) {
      return;
    }
    cleaned = true;
    for (const object of objectsFromObserved(observedCommands)) {
      await removeObject(engine, object);
    }
    rmSync(home, { recursive: true, force: true });
  };

  try {
    const settings = configuredSettings();
    mkdirSync(join(home, "config"), { recursive: true });
    writeFileSync(join(home, "config", "config.json"), JSON.stringify(settings, null, 2));
    return {
      name: target.name,
      engine,
      home,
      settings,
      runId: makeRunId(),
      cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

function requireOpened(opened: E2eTarget | undefined, name: string): E2eTarget {
  if (opened === undefined) {
    throw new Bug(`the test target ${name} is not open`);
  }
  return opened;
}

export function forEachTarget(subject: string, body: (target: E2eTarget) => void): void {
  const parsed = parseTestTargets(process.env[E2E_TARGET_ENV]);
  if (parsed.kind !== "success") {
    throw new Bug(parsed.message);
  }
  setDefaultTimeout(TEST_TIME_LIMIT_MS);
  for (const testTarget of parsed.value) {
    describe(`${subject} on ${testTarget.name}`, () => {
      let opened: E2eTarget | undefined;
      const current = (): E2eTarget => requireOpened(opened, testTarget.name);
      const target: E2eTarget = {
        name: testTarget.name,
        get engine(): EngineAccess {
          return current().engine;
        },
        get home(): string {
          return current().home;
        },
        get settings(): Record<string, unknown> {
          return current().settings;
        },
        get runId(): string {
          return current().runId;
        },
        async cleanup(): Promise<void> {
          const value = opened;
          if (value !== undefined) {
            await value.cleanup();
          }
        },
      };
      beforeAll(async () => {
        opened = await openE2eTarget(testTarget.name);
      });
      afterAll(async () => {
        const value = opened;
        opened = undefined;
        if (value !== undefined) {
          await value.cleanup();
        }
      });
      body(target);
    });
  }
}
