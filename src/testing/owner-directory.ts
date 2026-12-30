import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  EngineOutput,
  EngineReply,
  FileReply,
  HostEngine,
  HostEngineFacts,
  HostEngineRefusal,
  InspectReply,
  ProgramResult,
} from "../controller/containers/host-engine";
import type { ObjectKind } from "../controller/engine-results/classify";
import type { ByteProcess } from "../controller/transport/host-command";
import { assertNever } from "../shared/bug";
import { ABSENT, type Outcome, success, unknown } from "../shared/outcome";
import { realEnvironment } from "./isolation";
import { runProgram } from "./run-program";

export type OwnerDirectory = {
  engine: HostEngine;
  directory: string;
  lose(when: "before" | "after"): void;
  remove(): Promise<void>;
};

const OWNER_DIRECTORY = "/manamurl/owner";

const DEFAULT_FACTS: HostEngineFacts = {
  engine: "podman",
  version: "5.7.0",
  architecture: process.arch === "arm64" ? "arm64" : "x86_64",
  seccomp: "yes",
  appArmor: "no",
};

const CREATE_VALUE_OPTIONS = new Set([
  "--name",
  "--label",
  "--env",
  "--user",
  "--cap-drop",
  "--security-opt",
  "--network",
  "--ip",
  "--volume",
  "--tmpfs",
  "--pids-limit",
  "--memory",
  "--cpus",
  "--sysctl",
]);

type HelperContainer = {
  command: string[];
  exitCode: number;
};

function parseHelperCreate(args: string[]): { name: string; command: string[] } | undefined {
  if (args[0] !== "create") {
    return undefined;
  }
  let name: string | undefined;
  let role: string | undefined;
  let imageIndex = -1;
  let index = 1;
  while (index < args.length) {
    const argument = args[index];
    if (argument === undefined) {
      break;
    }
    if (argument.startsWith("--")) {
      const equals = argument.indexOf("=");
      const option = equals === -1 ? argument : argument.slice(0, equals);
      if (CREATE_VALUE_OPTIONS.has(option)) {
        const value = equals === -1 ? args[index + 1] : argument.slice(equals + 1);
        index += equals === -1 ? 2 : 1;
        if (option === "--name") {
          name = value;
        }
        if (option === "--label" && value !== undefined) {
          const separator = value.indexOf("=");
          if (separator !== -1 && value.slice(0, separator) === "manamurl.role") {
            role = value.slice(separator + 1);
          }
        }
        continue;
      }
      index += 1;
      continue;
    }
    imageIndex = index;
    break;
  }
  if (imageIndex === -1 || name === undefined || role !== "helper") {
    return undefined;
  }
  return { name, command: args.slice(imageIndex + 1) };
}

function escapedDirectory(directory: string): string {
  return directory
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("$", "\\$")
    .replaceAll("`", "\\`");
}

function replacementWords(command: string[], directory: string): string[] {
  const escaped = escapedDirectory(directory);
  return command.map((word) => word.replaceAll(OWNER_DIRECTORY, escaped));
}

async function runHelperCommand(
  directory: string,
  command: string[],
  stdin: string,
): Promise<ProgramResult> {
  const result = await runProgram(replacementWords(command, directory), {
    env: { ...realEnvironment },
    stdin,
    cwd: directory,
  });
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
      return { exitCode: 127, stdout: "", stderr: result.message };
    case "unknown":
      return { exitCode: 1, stdout: "", stderr: result.message };
    default:
      return assertNever(result);
  }
}

function endedProcess(cause: string): ByteProcess {
  let delivered = false;
  return {
    write(): void {},
    onBytes(): void {},
    onEnd(run: (value: string) => void): void {
      if (!delivered) {
        delivered = true;
        run(cause);
      }
    },
    kill(): void {},
  };
}

export async function makeOwnerDirectory(directory?: string): Promise<OwnerDirectory> {
  const path = directory === undefined ? mkdtempSync(join(tmpdir(), "manamurl-owner-")) : directory;
  mkdirSync(path, { recursive: true });
  const containers = new Map<string, HelperContainer>();
  const volumes = new Map<string, Record<string, string>>();
  let lost: "before" | "after" | undefined;

  function optionValues(args: string[], option: string): string[] {
    const values: string[] = [];
    for (let index = 0; index < args.length; index++) {
      if (args[index] !== option) {
        continue;
      }
      const value = args[index + 1];
      if (value !== undefined) {
        values.push(value);
        index += 1;
      }
    }
    return values;
  }

  function recordMounts(args: string[]): void {
    for (const mount of optionValues(args, "--volume")) {
      const name = mount.slice(0, mount.indexOf(":"));
      if (name !== "" && !volumes.has(name)) {
        volumes.set(name, {});
      }
    }
  }

  function createVolume(args: string[]): void {
    const name = args[args.length - 1];
    if (name === undefined) {
      return;
    }
    const labels: Record<string, string> = {};
    for (const pair of optionValues(args, "--label")) {
      const equals = pair.indexOf("=");
      if (equals !== -1) {
        labels[pair.slice(0, equals)] = pair.slice(equals + 1);
      }
    }
    volumes.set(name, labels);
  }

  function takeLost(): "before" | "after" | undefined {
    const value = lost;
    lost = undefined;
    return value;
  }

  function answerChange(args: string[]): Promise<Outcome<EngineOutput, HostEngineRefusal>> {
    if (args[0] === "volume" && args[1] === "create") {
      createVolume(args);
      return Promise.resolve(success({ stdout: "", stderr: "" }));
    }
    const helper = parseHelperCreate(args);
    if (helper !== undefined) {
      recordMounts(args);
      containers.set(helper.name, { command: helper.command, exitCode: 0 });
      return Promise.resolve(success({ stdout: "", stderr: "" }));
    }
    if (args[0] === "rm") {
      const name = args[args.length - 1];
      if (name !== undefined) {
        containers.delete(name);
      }
    }
    const when = takeLost();
    if (when !== undefined) {
      return Promise.resolve(unknown("no_answer", "the engine gave no answer"));
    }
    return Promise.resolve(success({ stdout: "", stderr: "" }));
  }

  const engine: HostEngine = {
    facts: DEFAULT_FACTS,
    read(_args: string[]): EngineReply {
      const when = takeLost();
      if (when !== undefined) {
        return Promise.resolve(unknown("no_answer", "the engine gave no answer"));
      }
      return Promise.resolve(success({ stdout: "", stderr: "" }));
    },
    change(args: string[], _stdin?: string): EngineReply {
      return answerChange(args);
    },
    async run(args: string[], stdin?: string): Promise<Outcome<ProgramResult, never>> {
      const name = args[args.length - 1];
      const container = name === undefined ? undefined : containers.get(name);
      if (args[0] !== "start" || container === undefined) {
        const when = takeLost();
        if (when !== undefined) {
          return unknown("no_answer", "the engine gave no answer");
        }
        return success({ exitCode: 0, stdout: "", stderr: "" });
      }
      const when = takeLost();
      if (when === "before") {
        return unknown("no_answer", "the helper gave no answer");
      }
      const result = await runHelperCommand(path, container.command, stdin ?? "");
      container.exitCode = result.exitCode;
      if (when === "after") {
        return unknown("no_answer", "the helper gave no answer");
      }
      return success(result);
    },
    inspect(kind: ObjectKind, name: string): InspectReply {
      const when = takeLost();
      if (when !== undefined) {
        return Promise.resolve(unknown("no_answer", "the engine gave no answer"));
      }
      if (kind === "volume") {
        const labels = volumes.get(name);
        if (labels === undefined) {
          return Promise.resolve(success(ABSENT));
        }
        return Promise.resolve(success({ found: true, item: { Name: name, Labels: labels } }));
      }
      if (kind !== "container") {
        return Promise.resolve(success(ABSENT));
      }
      const container = containers.get(name);
      if (container === undefined) {
        return Promise.resolve(success(ABSENT));
      }
      return Promise.resolve(
        success({
          found: true,
          item: { State: { Status: "exited", ExitCode: container.exitCode } },
        }),
      );
    },
    readHostFile(_path: string): FileReply {
      const when = takeLost();
      if (when !== undefined) {
        return Promise.resolve(unknown("no_answer", "the engine gave no answer"));
      }
      return Promise.resolve(success(""));
    },
    openStream(_args: string[]): ByteProcess {
      const when = takeLost();
      if (when !== undefined) {
        return endedProcess("the engine gave no answer");
      }
      return endedProcess("ended");
    },
  };

  return {
    engine,
    directory: path,
    lose(when: "before" | "after"): void {
      lost = when;
    },
    async remove(): Promise<void> {
      containers.clear();
      volumes.clear();
      rmSync(path, { recursive: true, force: true });
    },
  };
}
