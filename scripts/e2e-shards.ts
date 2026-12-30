import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { basename, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { failure, type Outcome, success } from "../src/shared/outcome";
import { parseTestTargets } from "../src/testing/e2e-target";
import { buildContainerProgram } from "./build";

const REPOSITORY_ROOT = resolve(import.meta.dir, "..");
const DEFAULT_STORE = "/tmp/manamurl-e2e-shards";
const DEFAULT_JOBS = 4;
const MINIMUM_JOBS = 1;
const MAXIMUM_JOBS = 16;
const SIGNAL_EXIT_CODE = 130;

// TRN-2 compares the whole temporary directory before and after its work.
export const EXCLUSIVE_FILES: readonly string[] = ["tests/e2e/engine-input.test.ts"];

export type ShardOptions = {
  readonly jobs: number;
  readonly store: string;
  readonly logs: string;
  readonly reset: boolean;
  readonly files: readonly string[] | undefined;
};

export type ShardArgumentReason = "bad_argument" | "forbidden_store";

export type E2eRunMode =
  { readonly kind: "sharded" } | { readonly kind: "serial"; readonly target: string };

export type FileQueue = {
  readonly files: readonly string[];
  readonly next: number;
};

function normalizeAbsolute(path: string): string {
  const normalized = normalize(path);
  if (normalized.length > 1 && normalized.endsWith(sep)) {
    return normalized.slice(0, -1);
  }
  return normalized;
}

function isWithin(path: string, directory: string): boolean {
  const rel = relative(directory, path);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function jobCountFailure(name: string, value: string): string | undefined {
  if (!/^\d+$/.test(value)) {
    return `${name} must be an integer from ${MINIMUM_JOBS} to ${MAXIMUM_JOBS}: ${value}`;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < MINIMUM_JOBS || parsed > MAXIMUM_JOBS) {
    return `${name} must be an integer from ${MINIMUM_JOBS} to ${MAXIMUM_JOBS}: ${value}`;
  }
  return undefined;
}

export function parseShardArguments(
  arguments_: readonly string[],
  workingDirectory: string,
  environmentJobs?: string,
): Outcome<ShardOptions, ShardArgumentReason> {
  let jobs = DEFAULT_JOBS;
  let hasJobsArgument = false;
  let store = DEFAULT_STORE;
  let logs: string | undefined;
  let reset = false;
  const files: string[] = [];

  for (let index = 0; index < arguments_.length; index++) {
    const argument = arguments_[index];
    if (argument === undefined) {
      continue;
    }
    if (argument === "--reset") {
      reset = true;
      continue;
    }
    if (argument === "--jobs" || argument === "--store" || argument === "--logs") {
      const value = arguments_[index + 1];
      if (value === undefined) {
        return failure("bad_argument", `${argument} needs a value`);
      }
      index++;
      if (argument === "--jobs") {
        const message = jobCountFailure("--jobs", value);
        if (message !== undefined) {
          return failure("bad_argument", message);
        }
        jobs = Number(value);
        hasJobsArgument = true;
      } else if (argument === "--store") {
        store = resolve(workingDirectory, value);
      } else {
        logs = resolve(workingDirectory, value);
      }
      continue;
    }
    if (argument.startsWith("--")) {
      return failure("bad_argument", `unknown option: ${argument}`);
    }
    files.push(argument);
  }

  if (!hasJobsArgument && environmentJobs !== undefined) {
    const message = jobCountFailure("MANAMURL_E2E_JOBS", environmentJobs);
    if (message !== undefined) {
      return failure("bad_argument", message);
    }
    jobs = Number(environmentJobs);
  }

  const resolvedStore = normalizeAbsolute(resolve(workingDirectory, store));
  if (isWithin(resolvedStore, "/dev")) {
    return failure("forbidden_store", `--store must not be /dev or below /dev: ${resolvedStore}`);
  }
  const resolvedLogs = logs === undefined ? join(resolvedStore, "logs") : logs;
  return success({
    jobs,
    store: resolvedStore,
    logs: resolvedLogs,
    reset,
    files: files.length === 0 ? undefined : files,
  });
}

export function chooseE2eRunMode(hostsText: string | undefined): Outcome<E2eRunMode, "not_valid"> {
  const parsed = parseTestTargets(hostsText);
  if (parsed.kind !== "success") {
    return failure("not_valid", parsed.message);
  }
  for (const target of parsed.value) {
    if (target.engine !== "podman" || target.ssh !== undefined) {
      return success({ kind: "serial", target: target.name });
    }
  }
  return success({ kind: "sharded" });
}

export function wrapperScript(realPodman: string, store: string, worker: number): string {
  const directory = join(store, `w${worker}`);
  return `#!/bin/sh\nexec ${realPodman} --root ${join(directory, "root")} --runroot ${join(directory, "run")} "$@"\n`;
}

export function resetCommands(
  realPodman: string,
  store: string,
  worker: number,
): readonly (readonly string[])[] {
  const directory = join(store, `w${worker}`);
  return [
    [
      realPodman,
      "--root",
      join(directory, "root"),
      "--runroot",
      join(directory, "run"),
      "rm",
      "--all",
      "--force",
    ],
    [realPodman, "unshare", "rm", "-rf", directory],
  ];
}

export function testCommand(file: string): readonly string[] {
  return ["bun", "test", file];
}

export function runnerCommandTexts(
  realPodman: string,
  store: string,
  jobs: number,
  files: readonly string[],
): readonly string[] {
  const texts: string[] = [];
  for (let worker = 1; worker <= jobs; worker++) {
    for (const command of resetCommands(realPodman, store, worker)) {
      texts.push(command.join(" "));
    }
  }
  for (const file of files) {
    texts.push(testCommand(file).join(" "));
  }
  return texts;
}

export function chooseRealPodman(
  pathText: string,
  storeDirectory: string,
  canRun: (path: string) => boolean,
): string | undefined {
  const store = normalizeAbsolute(storeDirectory);
  for (const entry of pathText.split(":")) {
    if (entry === "" || !isAbsolute(entry)) {
      continue;
    }
    const candidate = normalizeAbsolute(join(entry, "podman"));
    if (isWithin(candidate, store)) {
      continue;
    }
    if (canRun(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export function createFileQueue(files: readonly string[]): FileQueue {
  return { files: [...files], next: 0 };
}

export function splitExclusive(files: readonly string[]): {
  readonly parallel: readonly string[];
  readonly exclusive: readonly string[];
} {
  const exclusiveFiles = new Set(EXCLUSIVE_FILES);
  const parallel: string[] = [];
  const exclusive: string[] = [];
  for (const file of files) {
    if (exclusiveFiles.has(file)) {
      exclusive.push(file);
    } else {
      parallel.push(file);
    }
  }
  return { parallel, exclusive };
}

export function takeNextFile(queue: FileQueue): {
  readonly file: string | undefined;
  readonly queue: FileQueue;
} {
  const file = queue.files[queue.next];
  if (file === undefined) {
    return { file: undefined, queue };
  }
  return { file, queue: { files: queue.files, next: queue.next + 1 } };
}

function canRunFile(path: string): boolean {
  try {
    if (!statSync(path).isFile()) {
      return false;
    }
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function defaultTestFiles(): string[] {
  const directory = join(REPOSITORY_ROOT, "tests", "e2e");
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".test.ts"))
    .map((entry) => `tests/e2e/${entry.name}`)
    .sort((first, second) => (first < second ? -1 : first > second ? 1 : 0));
}

function prepareWorker(realPodman: string, options: ShardOptions, worker: number): void {
  const directory = join(options.store, `w${worker}`);
  const binDirectory = join(directory, "bin");
  mkdirSync(join(directory, "root"), { recursive: true });
  mkdirSync(join(directory, "run"), { recursive: true });
  mkdirSync(binDirectory, { recursive: true });
  const wrapperPath = join(binDirectory, "podman");
  writeFileSync(wrapperPath, wrapperScript(realPodman, options.store, worker), { mode: 0o755 });
  chmodSync(wrapperPath, 0o755);
}

async function runCommand(command: readonly string[]): Promise<number> {
  const child = Bun.spawn([...command], {
    cwd: REPOSITORY_ROOT,
    stdout: "inherit",
    stderr: "inherit",
  });
  return await child.exited;
}

async function resetWorkers(realPodman: string, options: ShardOptions): Promise<number> {
  for (let worker = 1; worker <= options.jobs; worker++) {
    const directory = join(options.store, `w${worker}`);
    mkdirSync(join(directory, "root"), { recursive: true });
    mkdirSync(join(directory, "run"), { recursive: true });
    for (const command of resetCommands(realPodman, options.store, worker)) {
      const code = await runCommand(command);
      if (code !== 0) {
        console.error(
          `e2e-shards: reset command failed with exit code ${code}: ${command.join(" ")}`,
        );
        return 1;
      }
    }
  }
  return 0;
}

type FileResult = {
  readonly passed: boolean;
};

async function runTestFile(
  file: string,
  worker: number,
  options: ShardOptions,
  children: Set<Bun.Subprocess>,
): Promise<FileResult> {
  const logPath = join(options.logs, `${basename(file)}.log`);
  const logDescriptor = openSync(logPath, "w");
  const started = performance.now();
  const binDirectory = join(options.store, `w${worker}`, "bin");
  let exitCode = 1;
  try {
    const child = Bun.spawn([...testCommand(file)], {
      cwd: REPOSITORY_ROOT,
      env: {
        ...process.env,
        PATH: `${binDirectory}:${process.env.PATH ?? ""}`,
      },
      stdout: logDescriptor,
      stderr: logDescriptor,
    });
    children.add(child);
    try {
      exitCode = await child.exited;
    } finally {
      children.delete(child);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeSync(logDescriptor, `error: ${message}\n`);
    exitCode = 1;
  }
  closeSync(logDescriptor);

  const seconds = Math.round((performance.now() - started) / 1000);
  const passed = exitCode === 0;
  console.log(`${passed ? "PASS" : "FAIL"} ${seconds}s w${worker} ${file}`);
  if (!passed) {
    const logText = readFileSync(logPath, "utf8");
    for (const line of logText.split(/\r?\n/)) {
      if (line.startsWith("(fail)") || line.startsWith("error:")) {
        console.log(line);
      }
    }
  }
  return { passed };
}

async function main(): Promise<number> {
  const parsed = parseShardArguments(
    process.argv.slice(2),
    process.cwd(),
    process.env.MANAMURL_E2E_JOBS,
  );
  if (parsed.kind !== "success") {
    console.error(`e2e-shards: ${parsed.message}`);
    return 2;
  }
  const options = parsed.value;

  const runMode = chooseE2eRunMode(process.env.MANAMURL_E2E_HOSTS);
  if (runMode.kind !== "success") {
    console.error(`e2e-shards: ${runMode.message}`);
    return 2;
  }
  if (runMode.value.kind === "serial") {
    console.log(
      `e2e: serial run, because the target ${runMode.value.target} is not rootless Podman on this machine`,
    );
    const command =
      options.files === undefined
        ? ["bun", "test", "tests/e2e"]
        : ["bun", "test", ...options.files];
    return await runCommand(command);
  }

  const uid = process.getuid?.();
  if (uid === 0) {
    console.error("e2e-shards: refusing to run as root; the containers must be rootless");
    return 2;
  }

  const files = options.files === undefined ? defaultTestFiles() : [...options.files];
  const { parallel, exclusive } = splitExclusive(files);
  const realPodman = chooseRealPodman(process.env.PATH ?? "", options.store, canRunFile);
  if (realPodman === undefined) {
    console.error(`e2e-shards: no podman in PATH outside ${options.store}`);
    return 2;
  }

  if (options.reset) {
    const resetCode = await resetWorkers(realPodman, options);
    if (resetCode !== 0) {
      return resetCode;
    }
  }
  for (let worker = 1; worker <= options.jobs; worker++) {
    prepareWorker(realPodman, options, worker);
  }
  mkdirSync(options.logs, { recursive: true });

  if (files.length > 0) {
    if (process.arch !== "x64" && process.arch !== "arm64") {
      console.error(`e2e-shards: the processor ${process.arch} has no container program`);
      return 2;
    }
    const code = await buildContainerProgram(process.arch);
    if (code !== 0) {
      console.error("e2e-shards: the container program did not build");
      return 1;
    }
  }

  const children = new Set<Bun.Subprocess>();
  const handleSignal = (): void => {
    for (const child of children) {
      child.kill();
    }
    process.exit(SIGNAL_EXIT_CODE);
  };
  process.once("SIGINT", handleSignal);
  process.once("SIGTERM", handleSignal);

  let queue = createFileQueue(parallel);
  let passedCount = 0;
  const started = performance.now();
  const runWorker = async (worker: number): Promise<void> => {
    for (;;) {
      const step = takeNextFile(queue);
      queue = step.queue;
      if (step.file === undefined) {
        return;
      }
      const result = await runTestFile(step.file, worker, options, children);
      if (result.passed) {
        passedCount++;
      }
    }
  };
  await Promise.all(Array.from({ length: options.jobs }, (_, index) => runWorker(index + 1)));
  for (const file of exclusive) {
    const result = await runTestFile(file, 1, options, children);
    if (result.passed) {
      passedCount++;
    }
  }
  process.off("SIGINT", handleSignal);
  process.off("SIGTERM", handleSignal);

  const totalSeconds = Math.round((performance.now() - started) / 1000);
  console.log(
    `e2e shards: ${passedCount} of ${files.length} files passed in ${totalSeconds} s with ${options.jobs} workers`,
  );
  return passedCount === files.length ? 0 : 1;
}

if (import.meta.main) {
  process.exit(await main());
}
