import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type {
  EngineReply,
  FileReply,
  HostEngine,
  HostEngineFacts,
  HostEngineRefusal,
  InspectReply,
  ProgramReply,
} from "../controller/containers/host-engine";
import type { Audit } from "../controller/containers/startup-sequence";
import { workspaceLabels } from "../controller/data-model/object-labels";
import { workspaceNames } from "../controller/data-model/object-names";
import type { Logger } from "../controller/diagnostics/logger";
import { createProblems } from "../controller/diagnostics/problems";
import { createSecretRegistry } from "../controller/diagnostics/redact";
import type { ObjectKind } from "../controller/engine-results/classify";
import type { EngineAccess } from "../controller/engine-results/engine";
import { createRefresher } from "../controller/git-flow/refresh";
import type { HostStatus } from "../controller/hosts/host-state";
import type { ManamurlDirectories } from "../controller/installation/directories";
import type { AgentCommands } from "../controller/lifecycle/agent-start";
import type { LifecycleDeps, LifecycleHost, StartStep } from "../controller/lifecycle/start";
import type { StartImages } from "../controller/lifecycle/start-images";
import { makeStartSteps } from "../controller/lifecycle/start-steps";
import { WorkspaceLinks } from "../controller/lifecycle/workspace-links";
import { WorkspaceLocks } from "../controller/lifecycle/workspace-lock";
import { openProjectRecords } from "../controller/projects/project-records";
import { openSettingsFile } from "../controller/settings/settings-file";
import { ownIdentity } from "../controller/store/controller-identity";
import type { StoreFaults } from "../controller/store/faults";
import { CONTROLLER_SCHEMA_VERSION, openStore, type Store } from "../controller/store/store";
import type { ByteProcess } from "../controller/transport/host-command";
import { assertNever, Bug } from "../shared/bug";
import type { Clock } from "../shared/clock";
import { ABSENT, failure, found, type Outcome, success, unknown } from "../shared/outcome";
import { ALL_RECORD_KINDS } from "../shared/records/all-kinds";
import { controllerIdentityKind, type HostRecord, hostKind } from "../shared/records/hosts";
import type { LifecycleData } from "../shared/records/lifecycle-data";
import {
  type ProjectRecord,
  projectKind,
  type WorkspaceRecord,
  workspaceKind,
} from "../shared/records/projects";
import type { RecordKind } from "../shared/records/record-kind";
import { makeGitRepository } from "./git-repository";
import { runProgram } from "./run-program";
import { SequenceIdSource, TestClock } from "./test-clock";
import {
  defaultScript,
  type SupervisorScript,
  startTestSupervisor,
  type TestSupervisor,
} from "./test-supervisor";

export type LinkCall = {
  method: string;
  id: number;
  params: unknown;
};

export type BenchOptions = {
  directory?: string;
  steps?: readonly StartStep[];
  hosts?: number;
  workspaces?: number;
  supervisor?: SupervisorScript;
  faults?: StoreFaults;
  audit?: Audit;
};

export type LifecycleBench = {
  deps: LifecycleDeps;
  clock: TestClock;
  engine: BenchEngine;
  directory: string;
  hostId: string;
  projectId: string;
  setSupervisor(s: SupervisorScript): void;
  supervisor(id: string): TestSupervisor;
  received(): Promise<LinkCall[]>;
  commands(): { at: number; argv: string[] }[];
  restartController(): Promise<void>;
  addWorkspace(change?: Partial<WorkspaceRecord>): Promise<string>;
  read(workspaceId: string): WorkspaceRecord;
  stop(): Promise<void>;
};

const REAL_ENVIRONMENT: Readonly<Record<string, string>> = (() => {
  const environment: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      environment[name] = value;
    }
  }
  return environment;
})();

const CONTROLLER_CHILD_PATH = resolve(import.meta.dir, "fixtures/lifecycle/controller-child.ts");

function spawnByteProcess(
  argv: string[],
  environment: Readonly<Record<string, string>>,
): ByteProcess {
  let child: Bun.Subprocess<"pipe", "pipe", "pipe"> | undefined;
  let bytesHandler: ((bytes: Uint8Array) => void) | undefined;
  let endHandler: ((cause: string) => void) | undefined;
  const pendingBytes: Uint8Array[] = [];
  let pendingEnd: string | undefined;
  let endDelivered = false;
  let ended = false;

  const deliverBytes = (bytes: Uint8Array): void => {
    if (bytesHandler === undefined) {
      pendingBytes.push(bytes);
      return;
    }
    bytesHandler(bytes);
  };

  const deliverEnd = (cause: string): void => {
    if (endDelivered) {
      return;
    }
    if (endHandler === undefined) {
      pendingEnd = cause;
      return;
    }
    endDelivered = true;
    endHandler(cause);
  };

  try {
    child = Bun.spawn({
      cmd: argv,
      env: { ...environment },
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
  } catch (error) {
    deliverEnd(error instanceof Error ? error.message : String(error));
  }

  if (child !== undefined) {
    const spawned = child;
    const stdoutReader = spawned.stdout.getReader();
    const stderrReader = spawned.stderr.getReader();
    const decoder = new TextDecoder();
    let stderrText = "";
    const readStdout = (async (): Promise<void> => {
      try {
        for (;;) {
          const next = await stdoutReader.read();
          if (next.done) {
            break;
          }
          if (next.value !== undefined) {
            deliverBytes(next.value);
          }
        }
      } catch (error) {
        deliverEnd(error instanceof Error ? error.message : String(error));
      }
    })();
    const readStderr = (async (): Promise<void> => {
      try {
        for (;;) {
          const next = await stderrReader.read();
          if (next.done) {
            break;
          }
          if (next.value !== undefined) {
            stderrText += decoder.decode(next.value, { stream: true });
          }
        }
      } catch (error) {
        void error;
      }
    })();
    void Promise.all([readStdout, readStderr, spawned.exited]).then(([, , code]) => {
      ended = true;
      const text = stderrText.trim();
      deliverEnd(text === "" ? `exit code ${code}` : `exit code ${code}: ${text}`);
    });
  }

  return {
    write(bytes: Uint8Array): void {
      if (ended || child === undefined) {
        return;
      }
      try {
        child.stdin.write(bytes);
        void Promise.resolve(child.stdin.flush()).catch(() => undefined);
      } catch (error) {
        void error;
      }
    },
    onBytes(run: (bytes: Uint8Array) => void): void {
      bytesHandler = run;
      while (pendingBytes.length > 0) {
        const chunk = pendingBytes.shift();
        if (chunk !== undefined) {
          run(chunk);
        }
      }
    },
    onEnd(run: (cause: string) => void): void {
      endHandler = run;
      if (pendingEnd !== undefined && !endDelivered) {
        endDelivered = true;
        run(pendingEnd);
      }
    },
    kill(): void {
      if (ended || child === undefined) {
        return;
      }
      try {
        child.kill("SIGKILL");
      } catch (error) {
        void error;
      }
    },
  };
}

function startSupervisorProcess(
  script: SupervisorScript,
  onSupervisor: (supervisor: TestSupervisor) => void,
): ByteProcess {
  let inner: ByteProcess | undefined;
  let bytesHandler: ((bytes: Uint8Array) => void) | undefined;
  let endHandler: ((cause: string) => void) | undefined;
  const pendingBytes: Uint8Array[] = [];
  const pendingWrites: Uint8Array[] = [];
  let pendingEnd: string | undefined;
  let endDelivered = false;
  let killed = false;

  const deliverBytes = (bytes: Uint8Array): void => {
    if (bytesHandler === undefined) {
      pendingBytes.push(bytes);
      return;
    }
    bytesHandler(bytes);
  };

  const deliverEnd = (cause: string): void => {
    if (endDelivered) {
      return;
    }
    if (endHandler === undefined) {
      pendingEnd = cause;
      return;
    }
    endDelivered = true;
    endHandler(cause);
  };

  void startTestSupervisor(script).then((supervisor) => {
    onSupervisor(supervisor);
    const process = spawnByteProcess(supervisor.argv, REAL_ENVIRONMENT);
    inner = process;
    process.onBytes(deliverBytes);
    process.onEnd(deliverEnd);
    for (const bytes of pendingWrites.splice(0)) {
      process.write(bytes);
    }
    if (killed) {
      process.kill();
    }
  });

  return {
    write(bytes: Uint8Array): void {
      if (inner === undefined) {
        pendingWrites.push(bytes);
        return;
      }
      inner.write(bytes);
    },
    onBytes(run: (bytes: Uint8Array) => void): void {
      bytesHandler = run;
      while (pendingBytes.length > 0) {
        const chunk = pendingBytes.shift();
        if (chunk !== undefined) {
          run(chunk);
        }
      }
      if (inner !== undefined) {
        inner.onBytes(run);
      }
    },
    onEnd(run: (cause: string) => void): void {
      endHandler = run;
      if (pendingEnd !== undefined && !endDelivered) {
        endDelivered = true;
        run(pendingEnd);
      }
      if (inner !== undefined) {
        inner.onEnd(run);
      }
    },
    kill(): void {
      killed = true;
      inner?.kill();
    },
  };
}

type BenchContainer = {
  name: string;
  id: string;
  image: string;
  labels: Record<string, string>;
  env?: Record<string, string>;
  running: boolean;
  exitCode?: number;
  outOfMemory?: boolean;
};

type BenchVolume = {
  name: string;
  labels: Record<string, string>;
};

type EngineState = {
  nextId: number;
  containers: BenchContainer[];
  volumes: BenchVolume[];
};

type HoldEntry = {
  words: string[];
  matched: boolean;
  promise: Promise<void>;
  resolve: () => void;
};

type AnswerEntry = {
  words: string[];
  outcome: Outcome<unknown>;
  remaining: number | undefined;
};

const DEFAULT_FACTS: HostEngineFacts = {
  engine: "podman",
  version: "5.7.0",
  architecture: "x86_64",
  seccomp: "yes",
  appArmor: "no",
};

const VALUE_OPTIONS = new Set([
  "--name",
  "--label",
  "--user",
  "--cap-drop",
  "--security-opt",
  "--network",
  "--env",
  "--ip",
  "--volume",
  "--tmpfs",
  "--pids-limit",
  "--memory",
  "--cpus",
]);

function startsWithWords(call: readonly string[], words: readonly string[]): boolean {
  if (words.length > call.length) {
    return false;
  }
  return words.every((word, index) => call[index] === word);
}

function addLabel(labels: Record<string, string>, pair: string): void {
  const equals = pair.indexOf("=");
  if (equals === -1) {
    labels[pair] = "";
    return;
  }
  labels[pair.slice(0, equals)] = pair.slice(equals + 1);
}

function castOutcome<T, R extends string>(outcome: Outcome<unknown>): Outcome<T, R> {
  return outcome as unknown as Outcome<T, R>;
}

// The controller child imports this file. It must not import owner-directory, because that
// imports the isolation preload, which cannot run in a program that bun test does not start.
type OwnerBenchState = {
  noAnswer: Set<string>;
};

type OwnerHelper = {
  workspaceId: string;
  command: string[];
  exitCode: number;
};

const OWNER_DIRECTORY = "/manamurl/owner";

const OWNER_CREATE_VALUE_OPTIONS = new Set([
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

function ownerHelperCreate(
  args: readonly string[],
): { name: string; workspaceId: string; command: string[] } | undefined {
  if (args[0] !== "create") {
    return undefined;
  }
  let name: string | undefined;
  let role: string | undefined;
  let workspaceId: string | undefined;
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
      if (OWNER_CREATE_VALUE_OPTIONS.has(option)) {
        const value = equals === -1 ? args[index + 1] : argument.slice(equals + 1);
        index += equals === -1 ? 2 : 1;
        if (option === "--name" && value !== undefined) {
          name = value;
        }
        if (option === "--label" && value !== undefined) {
          const separator = value.indexOf("=");
          if (separator !== -1 && value.slice(0, separator) === "manamurl.role") {
            role = value.slice(separator + 1);
          }
        }
        if (option === "--volume" && value !== undefined) {
          const match = /^manamurl-([a-z0-9]{6,32})-owner:\/manamurl\/owner(?::ro)?$/.exec(value);
          if (match !== null && match[1] !== undefined) {
            workspaceId = match[1];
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
  if (name === undefined || role !== "helper" || workspaceId === undefined) {
    return undefined;
  }
  return {
    name,
    workspaceId,
    command: imageIndex === -1 ? [] : args.slice(imageIndex + 1),
  };
}

function escapedDirectory(directory: string): string {
  return directory
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("$", "\\$")
    .replaceAll("`", "\\`");
}

function ownerCommandWords(command: string[], directory: string): string[] {
  const escaped = escapedDirectory(directory);
  return command.map((word) => word.replaceAll(OWNER_DIRECTORY, escaped));
}

export class BenchEngine implements HostEngine {
  readonly facts: HostEngineFacts = DEFAULT_FACTS;
  private readonly directory: string;
  private readonly clock: Clock | undefined;
  private readonly holds: HoldEntry[] = [];
  private readonly answers: AnswerEntry[] = [];
  private readonly timed: { at: number; argv: string[] }[] = [];
  private readonly ownerRoot: string;
  private readonly ownerState: OwnerBenchState;
  private readonly ownerHelpers = new Map<string, OwnerHelper>();

  constructor(directory: string, clock?: Clock, ownerState?: OwnerBenchState) {
    this.directory = directory;
    this.clock = clock;
    this.ownerRoot = join(directory, "owner");
    this.ownerState = ownerState ?? { noAnswer: new Set() };
  }

  seedVolume(name: string, labels: Record<string, string>): void {
    const data = this.readState();
    if (!data.volumes.some((volume) => volume.name === name)) {
      data.volumes.push({ name, labels: { ...labels } });
      this.writeState(data);
    }
  }

  setOwnerNoAnswer(workspaceId: string, noAnswer: boolean): void {
    if (noAnswer) {
      this.ownerState.noAnswer.add(workspaceId);
    } else {
      this.ownerState.noAnswer.delete(workspaceId);
    }
  }

  private recordVolumeMounts(args: readonly string[]): void {
    const data = this.readState();
    let changed = false;
    for (let index = 1; index < args.length; index++) {
      if (args[index] !== "--volume") {
        continue;
      }
      const mount = args[index + 1];
      index += 1;
      if (mount === undefined) {
        continue;
      }
      const separator = mount.indexOf(":");
      const name = separator === -1 ? mount : mount.slice(0, separator);
      if (name === "" || data.volumes.some((volume) => volume.name === name)) {
        continue;
      }
      data.volumes.push({ name, labels: {} });
      changed = true;
    }
    if (changed) {
      this.writeState(data);
    }
  }

  private ownerDirectoryPath(workspaceId: string): string {
    return join(this.ownerRoot, workspaceId);
  }

  private async ownerChange(
    args: string[],
    stdin?: string,
  ): Promise<Outcome<{ stdout: string; stderr: string }, HostEngineRefusal> | undefined> {
    void stdin;
    if (args[0] === "create") {
      const helper = ownerHelperCreate(args);
      if (helper === undefined) {
        return undefined;
      }
      this.recordVolumeMounts(args);
      await mkdir(this.ownerDirectoryPath(helper.workspaceId), {
        recursive: true,
        mode: 0o700,
      });
      this.ownerHelpers.set(helper.name, {
        workspaceId: helper.workspaceId,
        command: helper.command,
        exitCode: 0,
      });
      return success({ stdout: "", stderr: "" });
    }
    if (args[0] === "rm") {
      const name = args[args.length - 1];
      if (name === undefined || !this.ownerHelpers.has(name)) {
        return undefined;
      }
      this.ownerHelpers.delete(name);
      return success({ stdout: "", stderr: "" });
    }
    return undefined;
  }

  private async ownerRun(args: string[], stdin?: string): Promise<ProgramReply | undefined> {
    if (args[0] !== "start") {
      return undefined;
    }
    const name = args[args.length - 1];
    if (name === undefined) {
      return undefined;
    }
    const helper = this.ownerHelpers.get(name);
    if (helper === undefined) {
      return undefined;
    }
    if (this.ownerState.noAnswer.has(helper.workspaceId)) {
      return unknown("no_answer", "the owner directory gave no answer");
    }
    const directory = this.ownerDirectoryPath(helper.workspaceId);
    const script = helper.command[2];
    if (script !== undefined && script.includes("printf absent") && script.includes("owner.json")) {
      const file = join(directory, "owner.json");
      helper.exitCode = 0;
      return success({
        exitCode: 0,
        stdout: existsSync(file) ? readFileSync(file, "utf8") : "absent",
        stderr: "",
      });
    }
    const ran = await runProgram(ownerCommandWords(helper.command, directory), {
      env: { ...REAL_ENVIRONMENT },
      ...(stdin === undefined ? {} : { stdin }),
      cwd: directory,
    });
    switch (ran.kind) {
      case "success":
        helper.exitCode = ran.value.exitCode;
        return success(ran.value);
      case "failure":
        helper.exitCode = 127;
        return success({ exitCode: 127, stdout: "", stderr: ran.message });
      case "unknown":
        helper.exitCode = 1;
        return success({ exitCode: 1, stdout: "", stderr: ran.message });
      default:
        return assertNever(ran);
    }
  }

  private async ownerInspect(kind: ObjectKind, name: string): Promise<InspectReply | undefined> {
    if (kind !== "container") {
      return undefined;
    }
    const helper = this.ownerHelpers.get(name);
    if (helper === undefined) {
      return undefined;
    }
    return success(
      found({
        State: { Status: "exited", ExitCode: helper.exitCode },
      }),
    );
  }

  recordedCalls(): { at: number; argv: string[] }[] {
    return this.timed.map((entry) => ({ at: entry.at, argv: [...entry.argv] }));
  }

  private get callsPath(): string {
    return join(this.directory, "engine-calls.jsonl");
  }

  private get statePath(): string {
    return join(this.directory, "engine-objects.json");
  }

  calls(): string[][] {
    if (!existsSync(this.callsPath)) {
      return [];
    }
    const text = readFileSync(this.callsPath, "utf8");
    const result: string[][] = [];
    for (const line of text.split("\n")) {
      if (line.length === 0) {
        continue;
      }
      const parsed: unknown = JSON.parse(line);
      if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === "string")) {
        throw new Bug("the bench engine call file has an unreadable line");
      }
      result.push(parsed as string[]);
    }
    return result;
  }

  hold(words: string[]): () => void {
    let resolve: () => void = () => {};
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    const entry: HoldEntry = { words: [...words], matched: false, promise, resolve };
    this.holds.push(entry);
    return () => {
      entry.matched = true;
      entry.resolve();
    };
  }

  answer(words: string[], outcome: Outcome<unknown>, times?: number): void {
    this.answers.push({
      words: [...words],
      outcome,
      remaining: times === undefined ? undefined : times,
    });
  }

  setContainer(
    name: string,
    state: { running: boolean; exitCode?: number; outOfMemory?: boolean } | "absent",
  ): void {
    const data = this.readState();
    if (state === "absent") {
      data.containers = data.containers.filter((container) => container.name !== name);
      this.writeState(data);
      return;
    }
    const index = data.containers.findIndex((container) => container.name === name);
    const existing = index >= 0 ? data.containers[index] : undefined;
    const id = existing?.id ?? `container-${data.nextId}`;
    if (existing === undefined) {
      data.nextId += 1;
    }
    const next: BenchContainer = {
      name,
      id,
      image: existing?.image ?? "",
      labels: existing?.labels ?? {},
      ...(existing?.env === undefined ? {} : { env: existing.env }),
      running: state.running,
      ...(state.exitCode === undefined ? {} : { exitCode: state.exitCode }),
      ...(state.outOfMemory === undefined ? {} : { outOfMemory: state.outOfMemory }),
    };
    if (index >= 0) {
      data.containers[index] = next;
    } else {
      data.containers.push(next);
    }
    this.writeState(data);
  }

  private readState(): EngineState {
    if (!existsSync(this.statePath)) {
      return { nextId: 1, containers: [], volumes: [] };
    }
    const parsed: unknown = JSON.parse(readFileSync(this.statePath, "utf8"));
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("nextId" in parsed) ||
      typeof parsed.nextId !== "number" ||
      !("containers" in parsed) ||
      !Array.isArray(parsed.containers)
    ) {
      throw new Bug("the bench engine object file is not correct");
    }
    const state = parsed as Partial<EngineState>;
    if (!Array.isArray(state.volumes)) {
      state.volumes = [];
    }
    return state as EngineState;
  }

  private writeState(data: EngineState): void {
    const temporaryPath = `${this.statePath}.${process.pid}.tmp`;
    writeFileSync(temporaryPath, JSON.stringify(data));
    renameSync(temporaryPath, this.statePath);
  }

  private recordCall(call: string[]): void {
    appendFileSync(this.callsPath, `${JSON.stringify(call)}\n`);
    if (this.clock !== undefined) {
      this.timed.push({ at: this.clock.now(), argv: [...call] });
    }
  }

  private async prepare(call: string[]): Promise<Outcome<unknown> | undefined> {
    this.recordCall(call);
    for (const hold of this.holds) {
      if (hold.matched) {
        continue;
      }
      if (startsWithWords(call, hold.words)) {
        hold.matched = true;
        await hold.promise;
        break;
      }
    }
    for (let index = 0; index < this.answers.length; index++) {
      const entry = this.answers[index];
      if (entry === undefined || !startsWithWords(call, entry.words)) {
        continue;
      }
      if (entry.remaining !== undefined) {
        if (entry.remaining <= 0) {
          continue;
        }
        entry.remaining -= 1;
        if (entry.remaining === 0) {
          this.answers.splice(index, 1);
        }
      }
      return entry.outcome;
    }
    return undefined;
  }

  private perform(args: string[]): Outcome<{ stdout: string; stderr: string }, HostEngineRefusal> {
    switch (args[0]) {
      case "create":
        return this.createContainer(args);
      case "start":
        return this.startContainer(args);
      case "stop":
        return this.stopContainer(args);
      case "rm":
        return this.removeContainer(args);
      case "volume":
        return this.volumeCommand(args);
      default:
        return success({ stdout: "", stderr: "" });
    }
  }

  private volumeCommand(
    args: string[],
  ): Outcome<{ stdout: string; stderr: string }, HostEngineRefusal> {
    if (args[1] === "rm") {
      const data = this.readState();
      const name = args[args.length - 1];
      if (name === undefined) {
        return failure("refused", "the volume rm command has no name");
      }
      if (!data.volumes.some((volume) => volume.name === name)) {
        return failure("absent", `${name}: the engine has no such volume`);
      }
      data.volumes = data.volumes.filter((volume) => volume.name !== name);
      this.writeState(data);
      return success({ stdout: name, stderr: "" });
    }
    if (args[1] !== "create") {
      return success({ stdout: "", stderr: "" });
    }
    const data = this.readState();
    const name = args[args.length - 1];
    if (name === undefined) {
      return failure("refused", "the volume create command has no name");
    }
    if (data.volumes.some((volume) => volume.name === name)) {
      return failure("name_in_use", `${name}: a volume with this name is in use`);
    }
    const labels: Record<string, string> = {};
    for (let index = 2; index < args.length; index++) {
      if (args[index] !== "--label") {
        continue;
      }
      const pair = args[index + 1];
      index += 1;
      if (pair !== undefined) {
        addLabel(labels, pair);
      }
    }
    data.volumes.push({ name, labels });
    this.writeState(data);
    return success({ stdout: name, stderr: "" });
  }

  private createContainer(
    args: string[],
  ): Outcome<{ stdout: string; stderr: string }, HostEngineRefusal> {
    const data = this.readState();
    let name: string | undefined;
    let image = "";
    const labels: Record<string, string> = {};
    const env: Record<string, string> = {};
    let index = 1;
    while (index < args.length) {
      const token = args[index];
      if (token === undefined) {
        break;
      }
      if (token === "--name") {
        name = args[index + 1] ?? name;
        index += 2;
        continue;
      }
      if (token === "--label") {
        const pair = args[index + 1];
        if (pair !== undefined) {
          addLabel(labels, pair);
        }
        index += 2;
        continue;
      }
      if (token === "--env") {
        const pair = args[index + 1];
        if (pair !== undefined) {
          const separator = pair.indexOf("=");
          if (separator === -1) {
            env[pair] = "";
          } else {
            env[pair.slice(0, separator)] = pair.slice(separator + 1);
          }
        }
        index += 2;
        continue;
      }
      if (VALUE_OPTIONS.has(token)) {
        index += 2;
        continue;
      }
      if (token.startsWith("--")) {
        index += 1;
        continue;
      }
      image = token;
      break;
    }
    if (name === undefined) {
      return failure("refused", "the create command has no name");
    }
    if (data.containers.some((container) => container.name === name)) {
      return failure("name_in_use", `${name}: a container with this name is in use`);
    }
    for (let index = 1; index < args.length; index++) {
      if (args[index] !== "--volume") {
        continue;
      }
      const mount = args[index + 1];
      index += 1;
      if (mount === undefined) {
        continue;
      }
      const separator = mount.indexOf(":");
      const volumeName = separator === -1 ? mount : mount.slice(0, separator);
      if (volumeName !== "" && !data.volumes.some((volume) => volume.name === volumeName)) {
        data.volumes.push({ name: volumeName, labels: {} });
      }
    }
    const id = `container-${data.nextId}`;
    data.nextId += 1;
    data.containers.push({
      name,
      id,
      image,
      labels,
      ...(Object.keys(env).length === 0 ? {} : { env }),
      running: false,
    });
    this.writeState(data);
    return success({ stdout: id, stderr: "" });
  }

  private startContainer(
    args: string[],
  ): Outcome<{ stdout: string; stderr: string }, HostEngineRefusal> {
    const name = args[args.length - 1];
    if (name === undefined || args.length < 2) {
      return failure("refused", "the start command has no name");
    }
    const data = this.readState();
    const index = data.containers.findIndex((container) => container.name === name);
    const existing = index >= 0 ? data.containers[index] : undefined;
    if (existing === undefined) {
      return failure("absent", `${name}: the engine has no such container`);
    }
    data.containers[index] = {
      name: existing.name,
      id: existing.id,
      image: existing.image,
      labels: existing.labels,
      ...(existing.env === undefined ? {} : { env: existing.env }),
      running: true,
    };
    this.writeState(data);
    return success({ stdout: name, stderr: "" });
  }

  private stopContainer(
    args: string[],
  ): Outcome<{ stdout: string; stderr: string }, HostEngineRefusal> {
    const name = args[args.length - 1];
    if (name === undefined || args.length < 2) {
      return failure("refused", "the stop command has no name");
    }
    const data = this.readState();
    const index = data.containers.findIndex((container) => container.name === name);
    const existing = index >= 0 ? data.containers[index] : undefined;
    if (existing === undefined) {
      return failure("absent", `${name}: the engine has no such container`);
    }
    data.containers[index] = { ...existing, running: false };
    this.writeState(data);
    return success({ stdout: name, stderr: "" });
  }

  private removeContainer(
    args: string[],
  ): Outcome<{ stdout: string; stderr: string }, HostEngineRefusal> {
    const name = args[args.length - 1];
    if (name === undefined || args.length < 2) {
      return failure("refused", "the rm command has no name");
    }
    const data = this.readState();
    const existing = data.containers.find((container) => container.name === name);
    if (existing === undefined) {
      return failure("absent", `${name}: the engine has no such container`);
    }
    data.containers = data.containers.filter((container) => container.name !== name);
    this.writeState(data);
    return success({ stdout: name, stderr: "" });
  }

  async read(args: string[]): EngineReply {
    const call = [...args];
    const answer = await this.prepare(call);
    if (answer !== undefined) {
      return castOutcome(answer);
    }
    return castOutcome(this.perform(call));
  }

  async change(args: string[], stdin?: string): EngineReply {
    const owned = await this.ownerChange(args, stdin);
    if (owned !== undefined) {
      return owned;
    }
    const call = [...args];
    const answer = await this.prepare(call);
    if (answer !== undefined) {
      return castOutcome(answer);
    }
    return castOutcome(this.perform(call));
  }

  async run(args: string[], stdin?: string): ProgramReply {
    const owned = await this.ownerRun(args, stdin);
    if (owned !== undefined) {
      return owned;
    }
    const call = [...args];
    const answer = await this.prepare(call);
    if (answer !== undefined) {
      return castOutcome(answer);
    }
    return success({ exitCode: 0, stdout: "", stderr: "" });
  }

  async inspect(kind: ObjectKind, name: string): InspectReply {
    const owned = await this.ownerInspect(kind, name);
    if (owned !== undefined) {
      return owned;
    }
    const call = ["inspect", kind, name];
    const answer = await this.prepare(call);
    if (answer !== undefined) {
      return castOutcome(answer);
    }
    if (kind === "volume") {
      const state = this.readState();
      const volume = state.volumes.find((entry) => entry.name === name);
      if (volume === undefined) {
        return success(ABSENT);
      }
      return success(found({ Name: volume.name, Labels: volume.labels }));
    }
    if (kind !== "container") {
      return success(ABSENT);
    }
    const data = this.readState();
    const container = data.containers.find((entry) => entry.name === name);
    if (container === undefined) {
      return success(ABSENT);
    }
    return success(
      found({
        Id: container.id,
        Name: container.name,
        State: {
          Running: container.running,
          ...(container.exitCode === undefined ? {} : { ExitCode: container.exitCode }),
          OOMKilled: container.outOfMemory ?? false,
        },
        Config: {
          Image: container.image,
          Labels: { ...container.labels },
          ...(container.env === undefined
            ? {}
            : {
                Env: Object.entries(container.env).map(([name, value]) => `${name}=${value}`),
              }),
        },
        NetworkSettings: { Networks: {} },
      }),
    );
  }

  async readHostFile(path: string): FileReply {
    const call = ["readHostFile", path];
    const answer = await this.prepare(call);
    if (answer !== undefined) {
      return castOutcome(answer);
    }
    return success("");
  }

  openStream(args: string[]): ByteProcess {
    this.recordCall(["openStream", ...args]);
    let ended = false;
    let endHandler: ((cause: string) => void) | undefined;
    return {
      write(bytes: Uint8Array): void {
        void bytes;
      },
      onBytes(run: (bytes: Uint8Array) => void): void {
        void run;
      },
      onEnd(run: (cause: string) => void): void {
        endHandler = run;
        if (ended) {
          run("killed");
        }
      },
      kill(): void {
        if (!ended) {
          ended = true;
          endHandler?.("killed");
        }
      },
    };
  }
}

async function repositoryHead(path: string): Promise<string> {
  const result = await runProgram(["git", "-C", path, "rev-parse", "HEAD"]);
  if (result.kind === "success" && result.value.exitCode === 0) {
    return result.value.stdout.trim();
  }
  return "0".repeat(40);
}

const DEFAULT_IMAGES: StartImages = async (context) => {
  const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
  const images = stored.found ? stored.item.lifecycle?.images : undefined;
  const nested = stored.found && stored.item.startSettings.nested === true;
  if (nested) {
    return success({
      workspace: images?.workspace ?? "w1",
      helper: images?.helper ?? "h1",
      engine: images?.engine ?? "e1",
    });
  }
  return success({
    workspace: images?.workspace ?? "w1",
    helper: images?.helper ?? "h1",
  });
};

const DEFAULT_AGENT: AgentCommands = {
  first: () => ["bash"],
  resume: () => ["bash"],
  env: {},
  promptRoute: "terminal",
};

function defaultStartSteps(audit?: Audit): StartStep[] {
  return makeStartSteps(DEFAULT_IMAGES, DEFAULT_AGENT, audit).map((step) => {
    if (step.name === "audit" || step.name === "repository") {
      return {
        name: step.name,
        run: async (): Promise<Outcome<true>> => success(true),
      };
    }
    return step;
  });
}

function defaultStartSettings(): Record<string, unknown> {
  return {
    host: "local",
    harness: "claude",
    model: "default",
    nested: false,
    networkMode: "open",
    allow: [],
    memoryMb: ABSENT,
    cpus: ABSENT,
    pids: 4096,
  };
}

const BENCH_CONTROLLER_ID = "a".repeat(32);

export async function makeLifecycleBench(options?: BenchOptions): Promise<LifecycleBench> {
  const callerDirectory = options?.directory;
  const owned = callerDirectory === undefined;
  const directory = callerDirectory ?? (await mkdtemp(join(tmpdir(), "manamurl-lifecycle-bench-")));
  if (callerDirectory !== undefined) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
  }

  const dirs: ManamurlDirectories = {
    config: join(directory, "config"),
    state: join(directory, "state"),
    data: join(directory, "data"),
    controlSockets: join(directory, "control-sockets"),
  };
  for (const path of [dirs.config, dirs.state, dirs.data, dirs.controlSockets]) {
    await mkdir(path, { recursive: true, mode: 0o700 });
  }

  const clock = new TestClock(1_000_000);
  const ids = new SequenceIdSource();
  const settingsFile = openSettingsFile({
    path: join(directory, "config.json"),
    clock,
    onChange() {},
  });

  async function openBenchStore(): Promise<Store> {
    const opened = await openStore({
      stateDirectory: dirs.state,
      kinds: ALL_RECORD_KINDS,
      clock,
      ...(options?.faults === undefined ? {} : { faults: options.faults }),
    });
    switch (opened.kind) {
      case "success":
        return opened.value;
      case "failure":
        throw new Bug(`the bench store did not open: ${opened.reason}`);
      case "unknown":
        throw new Bug(`the bench store did not open: ${opened.cause}`);
      default:
        return assertNever(opened);
    }
  }

  let store = await openBenchStore();

  async function putRecord<T>(kind: RecordKind<T>, value: T): Promise<void> {
    const result = await store.put(kind, value);
    switch (result.kind) {
      case "success":
        return;
      case "failure":
        throw new Bug(`the bench store refused ${kind.name}: ${result.message}`);
      case "unknown":
        throw new Bug(`the bench store did not answer for ${kind.name}: ${result.message}`);
      default:
        return assertNever(result);
    }
  }

  async function ensureControllerIdentity(): Promise<void> {
    const storedIdentity = store.get(controllerIdentityKind, ["controller"]);
    if (!storedIdentity.found) {
      await putRecord(controllerIdentityKind, {
        controllerId: BENCH_CONTROLLER_ID,
        schemaVersion: CONTROLLER_SCHEMA_VERSION,
      });
    }
  }

  await ensureControllerIdentity();

  const ownerRoot = join(directory, "owner");
  const ownerState: OwnerBenchState = { noAnswer: new Set() };
  const engine = new BenchEngine(directory, clock, ownerState);
  const hostCount = options?.hosts ?? 1;
  const hostId = "local";
  for (let index = 0; index < hostCount; index++) {
    const id = index === 0 ? hostId : index.toString(16).padStart(10, "0");
    const storedHost = store.get(hostKind, [id]);
    if (!storedHost.found) {
      const host: HostRecord = {
        id,
        name: index === 0 ? "local" : `host-${index}`,
        logins: true,
        maxWorkspaces: 4,
      };
      await putRecord(hostKind, host);
    }
  }

  const projectId = "project1";
  const gitRepositories: string[] = [];
  let head: string;
  const storedProject = store.get(projectKind, [projectId]);
  if (storedProject.found) {
    head = await repositoryHead(storedProject.item.source);
  } else {
    const repository = await makeGitRepository({ "README.md": "Bench repository\n" });
    if (repository.kind !== "success") {
      await store.close();
      throw new Bug(`the bench git repository failed: ${repository.message}`);
    }
    gitRepositories.push(repository.value.path);
    head = repository.value.head;
    const project: ProjectRecord = {
      id: projectId,
      name: "project",
      source: repository.value.path,
      settings: { mainBranch: "main" },
      approvedAddresses: [],
    };
    await putRecord(projectKind, project);
  }

  let records = openProjectRecords(store);
  let refresher = createRefresher({
    clock,
    records,
    directories: dirs,
    countRunning: () => 0,
  });
  const problems = createProblems(clock);
  const registry = createSecretRegistry();
  const LEVEL_ORDER = { error: 0, warn: 1, info: 2, debug: 3 } as const;
  let logLevel: keyof typeof LEVEL_ORDER = "info";
  const logEntries: unknown[] = [];
  const logger: Logger = {
    log(input): void {
      if (LEVEL_ORDER[input.level] <= LEVEL_ORDER[logLevel]) {
        logEntries.push(input);
      }
    },
    setLevel(level): void {
      logLevel = level;
    },
  };

  const access: EngineAccess = {
    kind: "podman",
    program: "podman",
    route: { kind: "local" },
    clock,
  };

  function hostOf(hostIdToFind: string): Outcome<LifecycleHost, string> {
    const foundHost = store.get(hostKind, [hostIdToFind]);
    if (!foundHost.found) {
      return failure("host_not_online", "The host is not online.");
    }
    const status = (): HostStatus => ({
      state: "online",
      containers: { known: true, value: [], at: clock.now() },
      lastGoodCheck: clock.now(),
    });
    return success({
      host: foundHost.item,
      access,
      engine,
      status,
    });
  }

  let supervisorScript: SupervisorScript =
    options?.supervisor ??
    defaultScript({
      answers: {
        "repo.init": [
          {
            ok: {
              state: "done",
              result: { head: "0".repeat(40), made: true },
            },
          },
        ],
        "term.open": [{ ok: { state: "done", result: true } }],
        "supervisor.log": [{ ok: { text: "" } }],
      },
    });
  const supervisors = new Map<string, TestSupervisor>();
  const allSupervisors: TestSupervisor[] = [];
  const links = new WorkspaceLinks({
    clock,
    open: (workspaceId) =>
      success(
        startSupervisorProcess(supervisorScript, (supervisor) => {
          supervisors.set(workspaceId, supervisor);
          allSupervisors.push(supervisor);
        }),
      ),
  });

  const locks = new WorkspaceLocks();

  const steps: readonly StartStep[] =
    options?.steps === undefined ? defaultStartSteps(options?.audit) : [...options.steps];

  const defaultLifecycle: LifecycleData = {
    taskPrompt: "Test task",
    attempt: 1,
    adopted: false,
    promptTyped: false,
  };

  function nextWorkspaceId(): string {
    for (;;) {
      const candidate = ids.randomId(8);
      if (!store.get(workspaceKind, [candidate]).found) {
        return candidate;
      }
    }
  }

  function ownerFilePath(workspaceId: string): string {
    return join(ownerRoot, workspaceId, "owner.json");
  }

  async function writeOwnerRecord(
    workspaceId: string,
    owner: { controllerId: string; controllerName: string },
  ): Promise<void> {
    await mkdir(join(ownerRoot, workspaceId), { recursive: true, mode: 0o700 });
    writeFileSync(
      ownerFilePath(workspaceId),
      `${JSON.stringify({
        version: 1,
        controllerId: owner.controllerId,
        controllerName: owner.controllerName,
        revision: 1,
        changedAt: clock.now(),
      })}\n`,
    );
  }

  async function addWorkspace(change?: Partial<WorkspaceRecord>): Promise<string> {
    const workspaceId = nextWorkspaceId();
    const base: WorkspaceRecord = {
      id: workspaceId,
      name: `workspace-${workspaceId}`,
      projectId,
      hostId,
      state: "stopped",
      role: "independent",
      agentStartMark: "none",
      branch: "main",
      baseCommit: head,
      startSettings: defaultStartSettings(),
      archived: false,
      pinned: false,
      lifecycle: { ...defaultLifecycle },
    };
    const record: WorkspaceRecord = {
      ...base,
      ...change,
      id: workspaceId,
      startSettings: change?.startSettings ?? defaultStartSettings(),
      lifecycle: (() => {
        const lifecycle = change?.lifecycle ?? { ...defaultLifecycle };
        if (lifecycle.images !== undefined) {
          return lifecycle;
        }
        return { ...lifecycle, images: { workspace: "w1", helper: "h1" } };
      })(),
    };
    await putRecord(workspaceKind, record);
    await writeOwnerRecord(workspaceId, ownIdentity(store));
    const ownerLabels = workspaceLabels({ workspaceId, projectId });
    engine.seedVolume(workspaceNames(workspaceId).ownerVolume, ownerLabels);
    return workspaceId;
  }

  function read(workspaceId: string): WorkspaceRecord {
    const stored = store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      throw new Bug(`there is no workspace ${workspaceId}`);
    }
    return stored.item;
  }

  function currentDeps(): LifecycleDeps {
    return {
      store,
      clock,
      ids,
      logger,
      problems,
      projects: records,
      refresher,
      dirs,
      hostOf,
      steps: [...steps],
      links,
      locks,
      registry,
      settings: () => settingsFile.state(),
    };
  }

  let deps = currentDeps();

  const workspaceCount = options?.workspaces ?? 0;
  for (let index = 0; index < workspaceCount; index++) {
    await addWorkspace({ state: "running" });
  }

  async function stop(): Promise<void> {
    for (const stored of store.list(workspaceKind)) {
      links.close(stored.value.id);
    }
    settingsFile.close();
    await refresher.stop();
    await store.close();
    await Promise.all(allSupervisors.map((supervisor) => supervisor.stop()));
    if (owned) {
      await rm(directory, { recursive: true, force: true });
      for (const path of gitRepositories) {
        await rm(path, { recursive: true, force: true });
      }
    }
  }

  const bench: LifecycleBench = {
    deps,
    clock,
    engine,
    directory,
    hostId,
    projectId,
    setSupervisor(s): void {
      supervisorScript = s;
    },
    supervisor(id): TestSupervisor {
      const link = links.get(id);
      const supervisor = supervisors.get(id);
      if (link.found === false || link.item.status().state !== "open" || supervisor === undefined) {
        throw new Bug(`there is no open test supervisor for workspace ${id}`);
      }
      return supervisor;
    },
    async received(): Promise<LinkCall[]> {
      const result: LinkCall[] = [];
      for (const supervisor of allSupervisors) {
        for (const call of await supervisor.received()) {
          result.push({ method: call.method, id: call.id, params: call.params });
        }
      }
      return result;
    },
    commands(): { at: number; argv: string[] }[] {
      return engine.recordedCalls();
    },
    async restartController(): Promise<void> {
      for (const stored of store.list(workspaceKind)) {
        links.close(stored.value.id);
      }
      await refresher.stop();
      await store.close();
      store = await openBenchStore();
      await ensureControllerIdentity();
      records = openProjectRecords(store);
      refresher = createRefresher({
        clock,
        records,
        directories: dirs,
        countRunning: () => 0,
      });
      deps = currentDeps();
      bench.deps = deps;
    },
    addWorkspace,
    read,
    stop,
  };

  return bench;
}

export async function setBenchOwner(
  bench: LifecycleBench,
  workspaceId: string,
  owner: { controllerId: string; controllerName: string } | "absent" | "no_answer",
): Promise<void> {
  const root = join(bench.directory, "owner", workspaceId);
  const file = join(root, "owner.json");
  if (owner === "no_answer") {
    bench.engine.setOwnerNoAnswer(workspaceId, true);
    return;
  }
  bench.engine.setOwnerNoAnswer(workspaceId, false);
  if (owner === "absent") {
    await rm(file, { force: true });
    return;
  }
  await mkdir(root, { recursive: true, mode: 0o700 });
  writeFileSync(
    file,
    `${JSON.stringify({
      version: 1,
      controllerId: owner.controllerId,
      controllerName: owner.controllerName,
      revision: 1,
      changedAt: bench.clock.now(),
    })}\n`,
  );
}

export function runControllerChild(
  directory: string,
  words: string[],
): { waitFor(line: string): Promise<void>; kill(): Promise<void> } {
  const child = Bun.spawn({
    cmd: [process.execPath, CONTROLLER_CHILD_PATH, directory, ...words],
    env: { ...REAL_ENVIRONMENT },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const lines: string[] = [];
  const waiters = new Map<string, Array<{ resolve: () => void; reject: (error: Error) => void }>>();
  const decoder = new TextDecoder();
  let stderrText = "";
  let finished = false;
  let endMessage = "";

  const stdoutReader = child.stdout.getReader();
  const stderrReader = child.stderr.getReader();
  const readStdout = (async (): Promise<void> => {
    let buffer = "";
    try {
      for (;;) {
        const next = await stdoutReader.read();
        if (next.done) {
          break;
        }
        if (next.value === undefined) {
          continue;
        }
        buffer += decoder.decode(next.value, { stream: true });
        for (;;) {
          const newline = buffer.indexOf("\n");
          if (newline < 0) {
            break;
          }
          const line = buffer.slice(0, newline).trimEnd();
          buffer = buffer.slice(newline + 1);
          if (line.length === 0) {
            continue;
          }
          lines.push(line);
          const waiting = waiters.get(line);
          if (waiting !== undefined) {
            waiters.delete(line);
            for (const waiter of waiting) {
              waiter.resolve();
            }
          }
        }
      }
    } catch (error) {
      void error;
    }
  })();
  const readStderr = (async (): Promise<void> => {
    try {
      for (;;) {
        const next = await stderrReader.read();
        if (next.done) {
          break;
        }
        if (next.value !== undefined) {
          stderrText += decoder.decode(next.value, { stream: true });
        }
      }
    } catch (error) {
      void error;
    }
  })();
  void Promise.all([child.exited, readStdout, readStderr]).then(([code]) => {
    finished = true;
    endMessage = `the controller child ended with code ${code}: ${stderrText.trim()}`;
    for (const waiting of waiters.values()) {
      for (const waiter of waiting) {
        waiter.reject(new Error(endMessage));
      }
    }
    waiters.clear();
  });

  return {
    waitFor(line: string): Promise<void> {
      if (lines.includes(line)) {
        return Promise.resolve();
      }
      if (finished) {
        return Promise.reject(new Error(endMessage));
      }
      return new Promise<void>((resolve, reject) => {
        const waiting = waiters.get(line) ?? [];
        waiting.push({ resolve, reject });
        waiters.set(line, waiting);
      });
    },
    async kill(): Promise<void> {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill("SIGKILL");
        } catch (error) {
          void error;
        }
      }
      await child.exited;
    },
  };
}
