import { failure, type Outcome, success, unknown } from "../../shared/outcome";

export type GitOutput = {
  exitCode: number;
  stdout: Uint8Array;
  stderr: string;
};

export type SafeGitOptions = {
  env?: Record<string, string>;
  timeoutMs?: number | null;
  lfsProgram?: string;
};

const DEFAULT_TIMEOUT_MS = 300000;
const DEFAULT_LFS_PROGRAM = "/usr/bin/git-lfs";
const AUTHOR_NAME = "Manamurl";
const AUTHOR_EMAIL = "manamurl@localhost";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function runSafeGit(
  args: string[],
  options: {
    cwd: string;
    stdin?: Uint8Array;
    exitCodes?: readonly number[];
    env?: Record<string, string>;
    timeoutMs?: number | null;
    lfsProgram?: string;
  },
): Promise<Outcome<GitOutput, "git_failed">> {
  const first = args[0] ?? "";
  const timeoutMs = options.timeoutMs === undefined ? DEFAULT_TIMEOUT_MS : options.timeoutMs;
  const lfsProgram = options.lfsProgram ?? DEFAULT_LFS_PROGRAM;
  const environment: Record<string, string | undefined> = {
    ...process.env,
    ...options.env,
    GIT_AUTHOR_NAME: AUTHOR_NAME,
    GIT_AUTHOR_EMAIL: AUTHOR_EMAIL,
    GIT_COMMITTER_NAME: AUTHOR_NAME,
    GIT_COMMITTER_EMAIL: AUTHOR_EMAIL,
  };
  const argv = [
    "git",
    "--no-optional-locks",
    "-C",
    options.cwd,
    "-c",
    "core.hooksPath=/dev/null",
    "-c",
    "core.fsmonitor=false",
    "-c",
    "core.untrackedCache=false",
    "-c",
    "core.attributesFile=/dev/null",
    "-c",
    "core.autocrlf=false",
    "-c",
    "gc.auto=0",
    "-c",
    `filter.lfs.clean=${lfsProgram} clean -- %f`,
    "-c",
    "filter.lfs.smudge=",
    "-c",
    "filter.lfs.process=",
    "-c",
    "filter.lfs.required=true",
    ...args,
  ];

  let child: Bun.Subprocess<"pipe", "pipe", "pipe">;
  try {
    const spawnOptions: {
      stdin: "pipe";
      stdout: "pipe";
      stderr: "pipe";
      cwd: string;
      env: Record<string, string | undefined>;
      timeout?: number;
    } = {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      cwd: options.cwd,
      env: environment,
    };
    if (timeoutMs !== null) {
      spawnOptions.timeout = timeoutMs;
    }
    child = Bun.spawn(argv, spawnOptions);
  } catch (error) {
    return unknown("no_answer", `git ${first} gave no answer: ${errorText(error)}`);
  }

  if (options.stdin !== undefined) {
    child.stdin.write(options.stdin);
  }
  child.stdin.end();

  const [exitCode, stdoutBuffer, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).arrayBuffer(),
    new Response(child.stderr).text(),
  ]);

  if (child.signalCode === "SIGTERM") {
    return unknown("timeout", `git ${first} gave no answer: timeout`);
  }

  const exitCodes = options.exitCodes ?? [0];
  if (!exitCodes.includes(exitCode)) {
    return failure("git_failed", `git ${first} failed: ${stderr.trim()}`);
  }
  return success({
    exitCode,
    stdout: new Uint8Array(stdoutBuffer),
    stderr,
  });
}
