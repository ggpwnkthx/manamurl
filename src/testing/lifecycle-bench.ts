import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  EngineReply,
  FileReply,
  HostEngine,
  HostEngineFacts,
  HostEngineRefusal,
  InspectReply,
  ProgramReply,
} from "../controller/containers/host-engine";
import type { Logger } from "../controller/diagnostics/logger";
import { createProblems } from "../controller/diagnostics/problems";
import type { ObjectKind } from "../controller/engine-results/classify";
import type { EngineAccess } from "../controller/engine-results/engine";
import { createRefresher } from "../controller/git-flow/refresh";
import type { HostStatus } from "../controller/hosts/host-state";
import type { ManamurlDirectories } from "../controller/installation/directories";
import type { LifecycleDeps, LifecycleHost, StartStep } from "../controller/lifecycle/start";
import { openProjectRecords } from "../controller/projects/project-records";
import { openStore } from "../controller/store/store";
import type { ByteProcess } from "../controller/transport/host-command";
import { assertNever, Bug } from "../shared/bug";
import { ABSENT, failure, found, type Outcome, success } from "../shared/outcome";
import { ALL_RECORD_KINDS } from "../shared/records/all-kinds";
import { type HostRecord, hostKind } from "../shared/records/hosts";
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

export type LifecycleBench = {
  deps: LifecycleDeps;
  clock: TestClock;
  engine: BenchEngine;
  directory: string;
  addWorkspace(change?: Partial<WorkspaceRecord>): Promise<string>;
  read(workspaceId: string): WorkspaceRecord;
  stop(): Promise<void>;
};

type BenchContainer = {
  name: string;
  id: string;
  image: string;
  labels: Record<string, string>;
  running: boolean;
  exitCode?: number;
  outOfMemory?: boolean;
};

type EngineState = {
  nextId: number;
  containers: BenchContainer[];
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

export class BenchEngine implements HostEngine {
  readonly facts: HostEngineFacts = DEFAULT_FACTS;
  private readonly directory: string;
  private readonly holds: HoldEntry[] = [];
  private readonly answers: AnswerEntry[] = [];

  constructor(directory: string) {
    this.directory = directory;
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
      return { nextId: 1, containers: [] };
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
    return parsed as EngineState;
  }

  private writeState(data: EngineState): void {
    const temporaryPath = `${this.statePath}.${process.pid}.tmp`;
    writeFileSync(temporaryPath, JSON.stringify(data));
    renameSync(temporaryPath, this.statePath);
  }

  private recordCall(call: string[]): void {
    appendFileSync(this.callsPath, `${JSON.stringify(call)}\n`);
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
      default:
        return success({ stdout: "", stderr: "" });
    }
  }

  private createContainer(
    args: string[],
  ): Outcome<{ stdout: string; stderr: string }, HostEngineRefusal> {
    const data = this.readState();
    let name: string | undefined;
    let image = "";
    const labels: Record<string, string> = {};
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
    const id = `container-${data.nextId}`;
    data.nextId += 1;
    data.containers.push({ name, id, image, labels, running: false });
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
    void stdin;
    const call = [...args];
    const answer = await this.prepare(call);
    if (answer !== undefined) {
      return castOutcome(answer);
    }
    return castOutcome(this.perform(call));
  }

  async run(args: string[], stdin?: string): ProgramReply {
    void stdin;
    const call = [...args];
    const answer = await this.prepare(call);
    if (answer !== undefined) {
      return castOutcome(answer);
    }
    return success({ exitCode: 0, stdout: "", stderr: "" });
  }

  async inspect(kind: ObjectKind, name: string): InspectReply {
    const call = ["inspect", kind, name];
    const answer = await this.prepare(call);
    if (answer !== undefined) {
      return castOutcome(answer);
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

export async function makeLifecycleBench(options?: {
  directory?: string;
  steps?: readonly StartStep[];
}): Promise<LifecycleBench> {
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
  const opened = await openStore({
    stateDirectory: dirs.state,
    kinds: ALL_RECORD_KINDS,
    clock,
  });
  switch (opened.kind) {
    case "success":
      break;
    case "failure":
      throw new Bug(`the bench store did not open: ${opened.reason}`);
    case "unknown":
      throw new Bug(`the bench store did not open: ${opened.cause}`);
    default:
      return assertNever(opened);
  }
  const store = opened.value;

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

  const engine = new BenchEngine(directory);
  const hostId = "local";
  let storedHost = store.get(hostKind, [hostId]);
  if (!storedHost.found) {
    const host: HostRecord = {
      id: hostId,
      name: "local",
      logins: true,
      maxWorkspaces: 4,
    };
    await putRecord(hostKind, host);
    storedHost = store.get(hostKind, [hostId]);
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

  const records = openProjectRecords(store);
  const refresher = createRefresher({
    clock,
    records,
    directories: dirs,
    countRunning: () => 0,
  });
  const problems = createProblems(clock);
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
      startSettings: { networkMode: "open" },
      archived: false,
      pinned: false,
      lifecycle: { ...defaultLifecycle },
    };
    const record: WorkspaceRecord = {
      ...base,
      ...change,
      id: workspaceId,
      startSettings: change?.startSettings ?? { networkMode: "open" },
      lifecycle: change?.lifecycle ?? { ...defaultLifecycle },
    };
    await putRecord(workspaceKind, record);
    return workspaceId;
  }

  function read(workspaceId: string): WorkspaceRecord {
    const stored = store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      throw new Bug(`there is no workspace ${workspaceId}`);
    }
    return stored.item;
  }

  const deps: LifecycleDeps = {
    store,
    clock,
    ids,
    logger,
    problems,
    projects: records,
    refresher,
    dirs,
    hostOf,
    steps: options?.steps === undefined ? [] : [...options.steps],
  };

  async function stop(): Promise<void> {
    await refresher.stop();
    await store.close();
    if (owned) {
      await rm(directory, { recursive: true, force: true });
      for (const path of gitRepositories) {
        await rm(path, { recursive: true, force: true });
      }
    }
  }

  return {
    deps,
    clock,
    engine,
    directory,
    addWorkspace,
    read,
    stop,
  };
}
