import { assertNever } from "../../shared/bug";
import { type Clock, systemClock } from "../../shared/clock";
import { CAUSE_TEXT, type Outcome, success, unknown } from "../../shared/outcome";
import { quoteCommand } from "./quote";
import { sshArguments } from "./ssh-arguments";
import type { SshRoute } from "./ssh-route";

export type HostRoute =
  | { kind: "local"; env?: Record<string, string>; withoutEnv?: readonly string[] }
  | {
      kind: "shell";
      prefix: readonly string[];
      env?: Record<string, string>;
      withoutEnv?: readonly string[];
    }
  | SshRoute;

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

export type ByteProcess = {
  write(bytes: Uint8Array): void;
  onBytes(run: (bytes: Uint8Array) => void): void;
  onEnd(run: (cause: string) => void): void;
  kill(): void;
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

function environmentForRoute(route: HostRoute): Record<string, string | undefined> {
  const baseEnv: Record<string, string | undefined> = { ...process.env };
  for (const name of route.withoutEnv ?? []) {
    delete baseEnv[name];
  }
  return {
    ...baseEnv,
    LC_ALL: "C",
    ...(route.env ?? {}),
  };
}

export function routeCommand(route: HostRoute, argv: readonly string[]): Outcome<string[], string> {
  switch (route.kind) {
    case "local":
      return success([...argv]);
    case "shell":
      return success([...route.prefix, quoteCommand(argv)]);
    case "ssh":
      return success([
        "ssh",
        ...sshArguments(route.ssh, `${route.directory}/0`, "batch"),
        quoteCommand(argv),
      ]);
    default:
      return assertNever(route);
  }
}

export function openHostStream(route: HostRoute, argv: readonly string[]): ByteProcess {
  let bytesHandler: ((bytes: Uint8Array) => void) | undefined;
  let endHandler: ((cause: string) => void) | undefined;
  const pendingBytes: Uint8Array[] = [];
  let pendingEnd: string | undefined;
  let endDelivered = false;
  let ended = false;
  let child: Bun.Subprocess<"pipe", "pipe", "pipe"> | undefined;
  let killTimerCancel: (() => void) | undefined;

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

  const finishEnd = (cause: string): void => {
    if (ended) {
      return;
    }
    ended = true;
    killTimerCancel?.();
    killTimerCancel = undefined;
    deliverEnd(cause);
  };

  const routeResult = routeCommand(route, argv);
  if (routeResult.kind !== "success") {
    finishEnd(routeResult.message);
  } else {
    try {
      child = Bun.spawn({
        cmd: routeResult.value,
        env: environmentForRoute(route),
        stdin: "pipe",
        stdout: "pipe",
        stderr: "pipe",
      });
    } catch (error) {
      finishEnd(errorText(error));
    }
  }

  if (child !== undefined) {
    const spawned = child;
    const stdoutReader = spawned.stdout.getReader();
    const stderrReader = spawned.stderr.getReader();
    const stderrChunks: Uint8Array[] = [];
    let stderrBytes = 0;
    let streamError: unknown;

    const readStdout = (async (): Promise<void> => {
      try {
        for (;;) {
          const { done, value } = await stdoutReader.read();
          if (done) {
            break;
          }
          if (value !== undefined) {
            if (bytesHandler === undefined) {
              pendingBytes.push(value);
            } else {
              bytesHandler(value);
            }
          }
        }
      } catch (error) {
        streamError = error;
      }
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
            stderrBytes += value.byteLength;
            while (stderrBytes > 4096 && stderrChunks.length > 0) {
              const first = stderrChunks[0];
              if (first === undefined) {
                break;
              }
              const excess = stderrBytes - 4096;
              if (first.byteLength <= excess) {
                stderrChunks.shift();
                stderrBytes -= first.byteLength;
              } else {
                stderrChunks[0] = first.subarray(excess);
                stderrBytes -= excess;
              }
            }
          }
        }
      } catch (error) {
        streamError = error;
      }
    })();

    void Promise.all([readStdout, readStderr, spawned.exited]).then(([, , code]) => {
      if (streamError !== undefined) {
        finishEnd(errorText(streamError));
        return;
      }
      const stderrText = new TextDecoder().decode(joinChunks(stderrChunks)).slice(-500).trim();
      finishEnd(`exit code ${code}: ${stderrText}`);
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
      } catch {
        return;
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
      child.kill("SIGTERM");
      if (killTimerCancel !== undefined) {
        return;
      }
      killTimerCancel = systemClock.after(KILL_DELAY_MS, () => {
        killTimerCancel = undefined;
        if (!ended && child !== undefined && child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
        }
      });
    },
  };
}

export async function runHostCommand(
  route: HostRoute,
  command: HostCommand,
  clock: Clock,
): Promise<Outcome<CommandOutput, never>> {
  if (command.signal?.aborted === true) {
    return unknown("interrupted", CAUSE_TEXT.interrupted, "");
  }

  const routeResult = routeCommand(route, command.argv);
  if (routeResult.kind === "unknown") {
    return unknown(routeResult.cause, routeResult.message, routeResult.externalText);
  }
  if (routeResult.kind === "failure") {
    return unknown("no_engine_program", routeResult.message, routeResult.reason);
  }
  const env = environmentForRoute(route);
  const spawnArgv = routeResult.value;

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
    if ((route.kind === "shell" || route.kind === "ssh") && exitCode === 255) {
      finish(unknown("connection_lost", CAUSE_TEXT.connection_lost, stderrSoFar()));
      return;
    }
    if ((route.kind === "shell" || route.kind === "ssh") && exitCode === 127) {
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
