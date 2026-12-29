import type { Clock } from "../../shared/clock";
import { CAUSE_TEXT, type Outcome, success, unknown } from "../../shared/outcome";

export type HostRoute = { kind: "local"; env?: Readonly<Record<string, string>> };

export type HostCommand = {
  argv: readonly string[];
  stdin?: Uint8Array;
  timeLimitMs: number | null;
};

export type CommandOutput = {
  exitCode: number;
  stdout: Uint8Array;
  stderr: string;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = error.code;
    if (typeof code === "string") {
      return code;
    }
  }
  return undefined;
}

function ignoreBrokenPipe(error: unknown): void {
  if (errorCode(error) !== "EPIPE") {
    throw error;
  }
}

function propagateUnexpected(error: unknown): never {
  throw error;
}

export async function runHostCommand(
  route: HostRoute,
  command: HostCommand,
  clock: Clock,
): Promise<Outcome<CommandOutput, never>> {
  void clock;
  const env: Record<string, string | undefined> = {
    ...process.env,
    LC_ALL: "C",
    ...(route.env ?? {}),
  };

  let process_: Bun.Subprocess<"pipe", "pipe", "pipe">;
  try {
    process_ = Bun.spawn({
      cmd: [...command.argv],
      env,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT" || code === "EACCES") {
      return unknown("no_engine_program", CAUSE_TEXT.no_engine_program, errorText(error));
    }
    return propagateUnexpected(error);
  }

  const stdoutPromise = new Response(process_.stdout).arrayBuffer();
  const stderrPromise = new Response(process_.stderr).text();

  if (command.stdin !== undefined) {
    try {
      await process_.stdin.write(command.stdin);
    } catch (error) {
      ignoreBrokenPipe(error);
    }
  }
  try {
    await process_.stdin.end();
  } catch (error) {
    ignoreBrokenPipe(error);
  }

  const [stdout, stderr, exitCode] = await Promise.all([
    stdoutPromise,
    stderrPromise,
    process_.exited,
  ]);

  return success({
    exitCode,
    stdout: new Uint8Array(stdout),
    stderr,
  });
}
