import type { Clock } from "../../shared/clock";
import { CAUSE_TEXT, type Outcome, success, unknown } from "../../shared/outcome";
import { quoteCommand } from "./quote";

export type HostRoute = ({ kind: "local" } | { kind: "shell"; prefix: readonly string[] }) & {
  env?: Readonly<Record<string, string>>;
  withoutEnv?: readonly string[];
};

export type HostCommand = {
  argv: readonly string[];
  stdin?: Uint8Array;
  timeLimitMs: number | null;
  signal?: AbortSignal;
  killDelayMs?: number;
  idleLimitMs?: number;
  onOutput?: (chunk: Uint8Array, stream: "stdout" | "stderr") => void;
};

// TRN-24: milliseconds to wait after SIGTERM before SIGKILL.
export const KILL_DELAY_MS = 1500;

// TRN-22: maximum time without output for a git transfer.
export const GIT_TRANSFER_IDLE_LIMIT_MS = 180000;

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

  const baseEnv: Record<string, string | undefined> = { ...process.env };
  for (const name of route.withoutEnv ?? []) {
    delete baseEnv[name];
  }
  const env: Record<string, string | undefined> = {
    ...baseEnv,
    LC_ALL: "C",
    ...(route.env ?? {}),
  };

  const spawnArgv =
    route.kind === "shell" ? [...route.prefix, quoteCommand(command.argv)] : [...command.argv];

  let process_: Bun.Subprocess<"ignore" | Uint8Array, "pipe", "pipe">;
  try {
    process_ = Bun.spawn({
      cmd: spawnArgv,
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
  let stdoutResult: Uint8Array = new Uint8Array(0);
  let stopCause: "timeout" | "interrupted" | undefined;
  let timeLimitTimerCancel: (() => void) | undefined;
  let idleTimerCancel: (() => void) | undefined;
  let killTimerCancel: (() => void) | undefined;
  let parentExited = false;
  let exitCode = 0;
  let streamsFinished = false;
  let resolved = false;
  let resolveOutcome!: (outcome: Outcome<CommandOutput, never>) => void;
  const outcomePromise = new Promise<Outcome<CommandOutput, never>>((resolve) => {
    resolveOutcome = resolve;
  });

  const readStdout = (async (): Promise<void> => {
    const chunks: Uint8Array[] = [];
    try {
      for (;;) {
        const { done, value } = await stdoutReader.read();
        if (done) {
          break;
        }
        if (value !== undefined) {
          chunks.push(value);
          command.onOutput?.(value, "stdout");
          resetIdleTimer();
        }
      }
    } catch (error) {
      streamReadError = error;
    }
    stdoutResult = joinChunks(chunks);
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
          command.onOutput?.(value, "stderr");
          resetIdleTimer();
        }
      }
    } catch (error) {
      streamReadError = error;
    }
  })();

  const stderrSoFar = (): string => new TextDecoder().decode(joinChunks(stderrChunks));

  const cleanup = (): void => {
    timeLimitTimerCancel?.();
    timeLimitTimerCancel = undefined;
    idleTimerCancel?.();
    idleTimerCancel = undefined;
    killTimerCancel?.();
    killTimerCancel = undefined;
    command.signal?.removeEventListener("abort", onAbort);
  };

  const parentHasExited = (): boolean =>
    parentExited || process_.exitCode !== null || process_.signalCode !== null;

  const cancelReaders = (): void => {
    void Promise.allSettled([stdoutReader.cancel(), stderrReader.cancel()]);
  };

  const finish = (outcome: Outcome<CommandOutput, never>): void => {
    if (resolved) {
      return;
    }
    resolved = true;
    cleanup();
    resolveOutcome(outcome);
  };

  const finishStopped = (): void => {
    if (stopCause === undefined) {
      return;
    }
    finish(unknown(stopCause, CAUSE_TEXT[stopCause], stderrSoFar()));
  };

  const stop = (cause: "timeout" | "interrupted"): void => {
    if (stopCause !== undefined || resolved) {
      return;
    }
    stopCause = cause;
    if (parentHasExited()) {
      const text = stderrSoFar();
      cancelReaders();
      finish(unknown(cause, CAUSE_TEXT[cause], text));
      return;
    }
    process_.kill("SIGTERM");
    killTimerCancel = clock.after(command.killDelayMs ?? KILL_DELAY_MS, () => {
      killTimerCancel = undefined;
      if (resolved) {
        return;
      }
      if (!parentHasExited()) {
        process_.kill("SIGKILL");
      }
      cancelReaders();
    });
  };

  function onAbort(): void {
    stop("interrupted");
  }

  function resetIdleTimer(): void {
    if (command.idleLimitMs === undefined) {
      return;
    }
    idleTimerCancel?.();
    idleTimerCancel = clock.after(command.idleLimitMs, () => {
      idleTimerCancel = undefined;
      stop("timeout");
    });
  }

  const maybeFinishSuccess = (): void => {
    if (resolved || stopCause !== undefined || !parentExited || !streamsFinished) {
      return;
    }
    if (streamReadError !== undefined) {
      finish(unknown("no_answer", CAUSE_TEXT.no_answer, errorText(streamReadError)));
      return;
    }
    if (route.kind === "shell" && exitCode === 255) {
      finish(unknown("connection_lost", CAUSE_TEXT.connection_lost, stderrSoFar()));
      return;
    }
    if (route.kind === "shell" && exitCode === 127) {
      finish(unknown("no_engine_program", CAUSE_TEXT.no_engine_program, stderrSoFar()));
      return;
    }
    finish(success({ exitCode, stdout: stdoutResult, stderr: stderrSoFar() }));
  };

  if (command.timeLimitMs !== null) {
    timeLimitTimerCancel = clock.after(command.timeLimitMs, () => {
      timeLimitTimerCancel = undefined;
      stop("timeout");
    });
  }
  resetIdleTimer();
  command.signal?.addEventListener("abort", onAbort, { once: true });

  void Promise.all([readStdout, readStderr]).then(() => {
    streamsFinished = true;
    maybeFinishSuccess();
  });

  void process_.exited.then((code) => {
    parentExited = true;
    exitCode = code;
    if (stopCause !== undefined) {
      cancelReaders();
      finishStopped();
      return;
    }
    maybeFinishSuccess();
  });

  return await outcomePromise;
}
