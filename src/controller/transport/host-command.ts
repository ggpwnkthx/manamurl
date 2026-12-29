import type { Clock } from "../../shared/clock";
import { CAUSE_TEXT, type Outcome, success, unknown } from "../../shared/outcome";

export type HostRoute = { kind: "local"; env?: Readonly<Record<string, string>> };

export type HostCommand = {
  argv: readonly string[];
  stdin?: Uint8Array;
  timeLimitMs: number | null;
  signal?: AbortSignal;
  killDelayMs?: number;
};

// TRN-24: milliseconds to wait after SIGTERM before SIGKILL.
export const KILL_DELAY_MS = 1500;

export type CommandOutput = {
  exitCode: number;
  stdout: Uint8Array;
  stderr: string;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function joinChunks(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) {
    total += chunk.byteLength;
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function runHostCommand(
  route: HostRoute,
  command: HostCommand,
  clock: Clock,
): Promise<Outcome<CommandOutput, never>> {
  if (command.signal?.aborted === true) {
    return unknown("interrupted", CAUSE_TEXT.interrupted, "");
  }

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

  const stdoutReader = process_.stdout.getReader();
  const stderrReader = process_.stderr.getReader();
  const stderrChunks: Uint8Array[] = [];
  let streamReadError: unknown;

  const readStdout = (async (): Promise<Uint8Array[]> => {
    const chunks: Uint8Array[] = [];
    try {
      for (;;) {
        const { done, value } = await stdoutReader.read();
        if (done) {
          break;
        }
        if (value !== undefined) {
          chunks.push(value);
        }
      }
    } catch (error) {
      streamReadError = error;
    }
    return chunks;
  })();

  const readStderr = (async (): Promise<void> => {
    try {
      for (;;) {
        const { done, value } = await stderrReader.read();
        if (done) {
          break;
        }
        if (value !== undefined) {
          stderrChunks.push(value);
        }
      }
    } catch (error) {
      streamReadError = error;
    }
  })();

  let stopCause: "timeout" | "interrupted" | undefined;
  let timeLimitTimerCancel: (() => void) | undefined;
  let killTimerCancel: (() => void) | undefined;

  const stderrSoFar = (): string => new TextDecoder().decode(joinChunks(stderrChunks));

  const cleanup = (): void => {
    timeLimitTimerCancel?.();
    timeLimitTimerCancel = undefined;
    killTimerCancel?.();
    killTimerCancel = undefined;
    command.signal?.removeEventListener("abort", onAbort);
  };

  const stop = (cause: "timeout" | "interrupted"): void => {
    if (stopCause !== undefined) {
      return;
    }
    stopCause = cause;
    process_.kill("SIGTERM");
    killTimerCancel = clock.after(command.killDelayMs ?? KILL_DELAY_MS, () => {
      killTimerCancel = undefined;
      process_.kill("SIGKILL");
      void Promise.allSettled([stdoutReader.cancel(), stderrReader.cancel()]);
    });
  };

  function onAbort(): void {
    stop("interrupted");
  }

  if (command.timeLimitMs !== null) {
    timeLimitTimerCancel = clock.after(command.timeLimitMs, () => {
      timeLimitTimerCancel = undefined;
      stop("timeout");
    });
  }
  command.signal?.addEventListener("abort", onAbort, { once: true });

  const exitCode = await process_.exited;
  if (stopCause !== undefined) {
    cleanup();
    void Promise.allSettled([stdoutReader.cancel(), stderrReader.cancel()]);
    return unknown(stopCause, CAUSE_TEXT[stopCause], stderrSoFar());
  }

  cleanup();
  const stdoutChunks = await readStdout;
  await readStderr;
  if (streamReadError !== undefined) {
    return unknown("no_answer", CAUSE_TEXT.no_answer, errorText(streamReadError));
  }

  return success({
    exitCode,
    stdout: joinChunks(stdoutChunks),
    stderr: stderrSoFar(),
  });
}
