import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { CAUSE_TEXT, failure, type Outcome, success, unknown } from "../../shared/outcome";
import {
  type CommandOutput,
  GIT_TRANSFER_IDLE_LIMIT_MS,
  type HostRoute,
  runHostCommand,
} from "../transport/host-command";

export type GitRefusal = "git_refused" | "git_absent";

export type GitCall = {
  directory?: string;
  args: readonly string[];
  stdin?: Uint8Array;
  signal?: AbortSignal;
  transfer?: boolean;
  ext?: { env?: Readonly<Record<string, string>> };
  env?: Readonly<Record<string, string>>;
  settings?: readonly [string, string][];
};

// GIT-8: the variables that `git rev-parse --local-env-vars` prints.
const GIT_LOCAL_ENV_VARS = [
  "GIT_ALTERNATE_OBJECT_DIRECTORIES",
  "GIT_CONFIG",
  "GIT_CONFIG_PARAMETERS",
  "GIT_CONFIG_COUNT",
  "GIT_OBJECT_DIRECTORY",
  "GIT_DIR",
  "GIT_WORK_TREE",
  "GIT_IMPLICIT_WORK_TREE",
  "GIT_GRAFT_FILE",
  "GIT_INDEX_FILE",
  "GIT_NO_REPLACE_OBJECTS",
  "GIT_REPLACE_REF_BASE",
  "GIT_PREFIX",
  "GIT_SHALLOW_FILE",
  "GIT_COMMON_DIR",
] as const;

const GIT_CONFIG_SETTINGS: ReadonlyArray<readonly [string, string]> = [
  ["core.hooksPath", "/dev/null"],
  ["core.fsmonitor", "false"],
  ["fetch.fsckObjects", "true"],
  ["fetch.fsck.badTimezone", "ignore"],
  ["fetch.fsck.missingSpaceBeforeDate", "ignore"],
  ["fetch.fsck.zeroPaddedFilemode", "ignore"],
  ["fetch.recurseSubmodules", "false"],
  ["gc.autoDetach", "false"],
  ["maintenance.autoDetach", "false"],
];

// GIT-8: text from a git command that means the command was refused.
const GIT_REFUSED_TEXTS = [
  "Authentication failed",
  "Permission denied",
  "could not read Username",
  "not found",
  "does not appear to be a git repository",
  "fsck error",
  "returned error: 4",
  "not allowed",
  "couldn't find remote ref",
] as const;

// GIT-8: text from a git command that means no connection came back.
const GIT_CONNECTION_TEXTS = [
  "Could not resolve",
  "Connection refused",
  "Could not connect",
  "timed out",
  "unable to access",
  "early EOF",
  "hung up",
  "RPC failed",
] as const;

// Addition to the specification.
const GIT_TIME_LIMIT_MS = 60000;

let gitSshCommand: Promise<string> | undefined;

async function readGitSshCommand(clock: Clock): Promise<string> {
  const fromEnvironment = process.env.GIT_SSH_COMMAND;
  if (fromEnvironment !== undefined && fromEnvironment !== "") {
    return `${fromEnvironment} -o BatchMode=yes`;
  }
  const route: HostRoute = { kind: "local", withoutEnv: GIT_LOCAL_ENV_VARS };
  const result = await runHostCommand(
    route,
    { argv: ["git", "config", "core.sshCommand"], timeLimitMs: GIT_TIME_LIMIT_MS },
    clock,
  );
  switch (result.kind) {
    case "success": {
      if (result.value.exitCode === 0) {
        const configured = new TextDecoder().decode(result.value.stdout).trim();
        if (configured !== "") {
          return `${configured} -o BatchMode=yes`;
        }
      }
      return "ssh -o BatchMode=yes";
    }
    case "failure":
      return assertNever(result.reason);
    case "unknown":
      return "ssh -o BatchMode=yes";
    default:
      return assertNever(result);
  }
}

function gitSshCommandFor(clock: Clock): Promise<string> {
  if (gitSshCommand === undefined) {
    gitSshCommand = readGitSshCommand(clock);
  }
  return gitSshCommand;
}

function gitEnvironment(
  sshCommand: string,
  settings: readonly (readonly [string, string])[],
): Record<string, string> {
  const allSettings = [...GIT_CONFIG_SETTINGS, ...settings];
  const environment: Record<string, string> = {
    GIT_CONFIG_COUNT: String(allSettings.length),
    GIT_TERMINAL_PROMPT: "0",
    GIT_ALLOW_PROTOCOL: "file:git:http:https:ssh",
    GIT_NO_LAZY_FETCH: "1",
    GIT_SSH_COMMAND: sshCommand,
  };
  allSettings.forEach(([key, value], index) => {
    environment[`GIT_CONFIG_KEY_${index}`] = key;
    environment[`GIT_CONFIG_VALUE_${index}`] = value;
  });
  return environment;
}

function classifyExit(stderr: string): Outcome<never, GitRefusal> {
  for (const text of GIT_REFUSED_TEXTS) {
    if (stderr.includes(text)) {
      return failure("git_refused", "git refused the command.", stderr);
    }
  }
  for (const text of GIT_CONNECTION_TEXTS) {
    if (stderr.includes(text)) {
      return unknown("connection_lost", CAUSE_TEXT.connection_lost, stderr);
    }
  }
  return unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, stderr);
}

export async function runGit(
  clock: Clock,
  call: GitCall,
): Promise<Outcome<CommandOutput, GitRefusal>> {
  const sshCommand = await gitSshCommandFor(clock);
  const environment = gitEnvironment(sshCommand, call.settings ?? []);
  if (call.ext !== undefined) {
    environment.GIT_ALLOW_PROTOCOL = "ext";
    if (call.ext.env !== undefined) {
      Object.assign(environment, call.ext.env);
    }
  }
  if (call.env !== undefined) {
    Object.assign(environment, call.env);
  }
  const route: HostRoute = {
    kind: "local",
    withoutEnv: GIT_LOCAL_ENV_VARS,
    env: environment,
  };
  const argv = [
    "git",
    ...(call.directory === undefined ? [] : ["-C", call.directory]),
    ...call.args,
  ];
  const command = {
    argv,
    timeLimitMs: call.transfer === true ? null : GIT_TIME_LIMIT_MS,
    ...(call.transfer === true ? { idleLimitMs: GIT_TRANSFER_IDLE_LIMIT_MS } : {}),
    ...(call.stdin === undefined ? {} : { stdin: call.stdin }),
    ...(call.signal === undefined ? {} : { signal: call.signal }),
  };
  const result = await runHostCommand(route, command, clock);
  switch (result.kind) {
    case "success": {
      const output = result.value;
      if (output.exitCode === 0) {
        return success(output);
      }
      return classifyExit(output.stderr);
    }
    case "failure":
      return assertNever(result.reason);
    case "unknown":
      if (result.cause === "no_engine_program") {
        return failure("git_absent", "The program git is not on this machine.");
      }
      return result;
    default:
      return assertNever(result);
  }
}
