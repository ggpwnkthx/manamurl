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

// Keep this list small and conservative: an unknown option ends the parse
// instead of guessing whether its next word is a value, an image or a name.
const CONTAINER_VALUE_OPTIONS = new Set([
  "--user",
  "--cap-drop",
  "--cap-add",
  "--network",
  "--net",
  "--security-opt",
  "--tmpfs",
  "--volume",
  "--label",
  "--env",
  "--publish",
  "--workdir",
  "--entrypoint",
  "--ip",
  "--memory",
  "--cpus",
  "--pids-limit",
  "--restart",
  "--sysctl",
  "--device",
]);
const CONTAINER_FLAG_OPTIONS = new Set([
  "--rm",
  "--read-only",
  "--detach",
  "--interactive",
  "--tty",
]);
const SHORT_CONTAINER_FLAGS = new Set(["d", "i", "t"]);
const SHORT_CONTAINER_VALUE_OPTIONS = new Set(["u", "v", "l", "e", "p", "w"]);

const VOLUME_NETWORK_VALUE_OPTIONS = new Set([
  "--label",
  "-l",
  "--opt",
  "-o",
  "--driver",
  "-d",
  "--subnet",
  "--gateway",
  "--ip-range",
  "--ipam-driver",
  "--label-file",
  "--config",
  "--config-from-file",
]);
const VOLUME_NETWORK_FLAG_OPTIONS = new Set(["--internal", "--disable-dns"]);

function containerName(args: readonly string[]): string | undefined {
  let name: string | undefined;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === undefined) {
      continue;
    }
    if (arg === "--") {
      return name;
    }
    if (arg === "-" || !arg.startsWith("-")) {
      return name;
    }
    if (arg.startsWith("--")) {
      if (arg === "--name" || arg.startsWith("--name=")) {
        if (name !== undefined) {
          return undefined;
        }
        let value: string | undefined;
        if (arg === "--name") {
          value = args[index + 1];
          index++;
        } else {
          value = arg.slice("--name=".length);
        }
        if (value === undefined || value === "" || value.startsWith("-")) {
          return undefined;
        }
        name = value;
        continue;
      }
      const equals = arg.indexOf("=");
      const option = equals === -1 ? arg : arg.slice(0, equals);
      if (CONTAINER_VALUE_OPTIONS.has(option)) {
        if (equals === -1) {
          if (args[index + 1] === undefined) {
            return undefined;
          }
          index++;
        }
        continue;
      }
      if (equals === -1 && CONTAINER_FLAG_OPTIONS.has(option)) {
        continue;
      }
      return undefined;
    }
    const body = arg.slice(1);
    for (let offset = 0; offset < body.length; offset++) {
      const short = body[offset];
      if (short === undefined) {
        continue;
      }
      if (SHORT_CONTAINER_FLAGS.has(short)) {
        continue;
      }
      if (SHORT_CONTAINER_VALUE_OPTIONS.has(short)) {
        if (offset === body.length - 1) {
          if (args[index + 1] === undefined) {
            return undefined;
          }
          index++;
        }
        break;
      }
      return undefined;
    }
  }
  return name;
}

function volumeOrNetworkName(args: readonly string[]): string | undefined {
  let name: string | undefined;
  const setName = (value: string): boolean => {
    if (value === "" || value.startsWith("-") || name !== undefined) {
      return false;
    }
    name = value;
    return true;
  };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === undefined) {
      continue;
    }
    if (arg === "--") {
      if (name !== undefined) {
        return undefined;
      }
      const value = args[index + 1];
      if (
        value === undefined ||
        value.startsWith("-") ||
        index + 2 !== args.length ||
        !setName(value)
      ) {
        return undefined;
      }
      return name;
    }
    if (arg === "-" || !arg.startsWith("-")) {
      if (index !== args.length - 1 || !setName(arg)) {
        return undefined;
      }
      return name;
    }
    if (arg.startsWith("--")) {
      if (arg === "--name" || arg.startsWith("--name=")) {
        let value: string | undefined;
        if (arg === "--name") {
          value = args[index + 1];
          index++;
        } else {
          value = arg.slice("--name=".length);
        }
        if (value === undefined || value.startsWith("-") || !setName(value)) {
          return undefined;
        }
        continue;
      }
      const equals = arg.indexOf("=");
      const option = equals === -1 ? arg : arg.slice(0, equals);
      if (VOLUME_NETWORK_VALUE_OPTIONS.has(option)) {
        if (equals === -1) {
          if (args[index + 1] === undefined) {
            return undefined;
          }
          index++;
        }
        continue;
      }
      if (equals === -1 && VOLUME_NETWORK_FLAG_OPTIONS.has(option)) {
        continue;
      }
      return undefined;
    }
    const body = arg.slice(1);
    let valid = false;
    for (let offset = 0; offset < body.length; offset++) {
      const short = body[offset];
      if (short === undefined) {
        continue;
      }
      if (short === "l" || short === "o" || short === "d") {
        if (offset === body.length - 1) {
          if (args[index + 1] === undefined) {
            return undefined;
          }
          index++;
        }
        valid = true;
        break;
      }
      return undefined;
    }
    if (!valid) {
      return undefined;
    }
  }
  return name;
}

function createdObject(args: readonly string[]): EngineObject | undefined {
  let commandIndex = 0;
  if (args[0] === "container" && (args[1] === "create" || args[1] === "run")) {
    commandIndex = 1;
  }
  const command = args[commandIndex];
  if (command === "create" || command === "run") {
    const name = containerName(args.slice(commandIndex + 1));
    if (name === undefined) {
      return undefined;
    }
    return { kind: "container", name };
  }
  const subcommand = args[commandIndex + 1];
  if ((command === "volume" || command === "network") && subcommand === "create") {
    const name = volumeOrNetworkName(args.slice(commandIndex + 2));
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
  let cleanupFailure: Error | undefined;
  const cleanup = async (): Promise<void> => {
    if (cleaned) {
      if (cleanupFailure !== undefined) {
        throw cleanupFailure;
      }
      return;
    }
    cleaned = true;
    const failures: string[] = [];
    try {
      for (const object of objectsFromObserved(observedCommands)) {
        const result = await removeObject(engine, object);
        if (result.kind === "failure") {
          const external =
            result.externalText === undefined || result.externalText.trim() === ""
              ? ""
              : `: ${result.externalText.trim()}`;
          failures.push(
            `could not remove ${object.kind} ${object.name}: ${result.reason} (${result.message}${external})`,
          );
        } else if (result.kind === "unknown") {
          const external =
            result.externalText === undefined || result.externalText.trim() === ""
              ? ""
              : `: ${result.externalText.trim()}`;
          failures.push(
            `could not remove ${object.kind} ${object.name}: ${result.cause} (${result.message}${external})`,
          );
        }
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
    if (failures.length > 0) {
      cleanupFailure = new Error(`cleanup failed: ${failures.join("; ")}`);
      throw cleanupFailure;
    }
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
    try {
      await cleanup();
    } catch (cleanupError) {
      const original = error instanceof Error ? error.message : String(error);
      const cleanupMessage =
        cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      throw new Error(`${original}; ${cleanupMessage}`);
    }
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
      body(target);
      // After the body: an afterAll of the test file then runs before the cleanup of the target,
      // so that a file can share a workspace among its tests and remove it itself.
      afterAll(async () => {
        const value = opened;
        opened = undefined;
        if (value !== undefined) {
          await value.cleanup();
        }
      });
    });
  }
}
