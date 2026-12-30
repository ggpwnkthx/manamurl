import { type Outcome, unknown } from "../../shared/outcome";
import type {
  EngineReply,
  FileReply,
  HostEngine,
  InspectReply,
  ProgramReply,
} from "../containers/host-engine";
import type { ByteProcess } from "../transport/host-command";

function abortReason(signal: AbortSignal): string {
  const reason: unknown = signal.reason;
  if (typeof reason === "string") {
    return reason;
  }
  if (reason instanceof Error) {
    return reason.message;
  }
  return reason === undefined ? "interrupted" : String(reason);
}

function endedProcess(cause: string): ByteProcess {
  let endHandler: ((cause: string) => void) | undefined;
  let delivered = false;
  const deliver = (): void => {
    if (delivered || endHandler === undefined) {
      return;
    }
    delivered = true;
    endHandler(cause);
  };
  return {
    write(): void {},
    onBytes(): void {},
    onEnd(run: (cause: string) => void): void {
      endHandler = run;
      deliver();
    },
    kill(): void {},
  };
}

export function abortableEngine(
  engine: HostEngine,
  signal: AbortSignal,
): { engine: HostEngine; settled(): Promise<void> } {
  const pending = new Set<Promise<unknown>>();

  function guard<T, R extends string>(start: () => Promise<Outcome<T, R>>): Promise<Outcome<T, R>> {
    if (signal.aborted) {
      return Promise.resolve(unknown("interrupted", abortReason(signal)));
    }
    const running = start();
    pending.add(running);
    const remove = (): void => {
      pending.delete(running);
    };
    running.then(remove, remove);
    return new Promise<Outcome<T, R>>((resolve, reject) => {
      let finished = false;
      const cleanup = (): void => {
        signal.removeEventListener("abort", onAbort);
      };
      const onAbort = (): void => {
        if (finished) {
          return;
        }
        finished = true;
        cleanup();
        resolve(unknown("interrupted", abortReason(signal)));
      };
      signal.addEventListener("abort", onAbort, { once: true });
      if (signal.aborted) {
        onAbort();
        return;
      }
      running.then(
        (value) => {
          if (finished) {
            return;
          }
          finished = true;
          cleanup();
          resolve(value);
        },
        (error: unknown) => {
          if (finished) {
            return;
          }
          finished = true;
          cleanup();
          reject(error);
        },
      );
    });
  }

  const wrapped: HostEngine = {
    facts: engine.facts,
    read(args: string[]): EngineReply {
      return guard(() => engine.read(args));
    },
    change(args: string[], stdin?: string): EngineReply {
      return guard(() => engine.change(args, stdin));
    },
    run(args: string[], stdin?: string): ProgramReply {
      return guard(() => engine.run(args, stdin));
    },
    inspect(kind, name): InspectReply {
      return guard(() => engine.inspect(kind, name));
    },
    readHostFile(path: string): FileReply {
      return guard(() => engine.readHostFile(path));
    },
    openStream(args: string[]): ByteProcess {
      if (signal.aborted) {
        return endedProcess(abortReason(signal));
      }
      return engine.openStream(args);
    },
  };

  return {
    engine: wrapped,
    async settled(): Promise<void> {
      while (pending.size > 0) {
        await Promise.allSettled([...pending]);
      }
    },
  };
}
