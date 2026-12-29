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

  let process_: Bun.Subprocess<"ignore" | Uint8Array, "pipe", "pipe">;
  try {
    process_ = Bun.spawn({
      cmd: [...command.argv],
      env,
      stdin: command.stdin ?? "ignore",
      stdout: "pipe",
      stderr: "pipe",
    });
  } catch (error) {
    return unknown("no_engine_program", CAUSE_TEXT.no_engine_program, errorText(error));
  }

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(process_.stdout).arrayBuffer(),
    new Response(process_.stderr).text(),
    process_.exited,
  ]);

  return success({
    exitCode,
    stdout: new Uint8Array(stdout),
    stderr,
  });
}
