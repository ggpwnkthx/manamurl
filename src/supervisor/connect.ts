import { createConnection, type Socket } from "node:net";
import type { Clock } from "../shared/clock";

const CONNECT_LIMIT_MS = 15_000; // TRN-29
const RETRY_INTERVAL_MS = 100;
const NO_ANSWER_TEXT = "manamurl: the supervisor does not answer";

export type ConnectDeps = {
  socketPath: string;
  stdin: ReadableStream<Uint8Array>;
  stdout: (bytes: Uint8Array) => Promise<void>;
  stderr: (text: string) => void;
  clock: Clock;
};

export async function runConnect(deps: ConnectDeps): Promise<number> {
  const { socketPath, stdin, stdout, stderr, clock } = deps;
  return await new Promise<number>((resolve) => {
    let finished = false;
    let socket: Socket | undefined;
    let retryTimer: (() => void) | undefined;
    let deadlineTimer: (() => void) | undefined;
    let firstByte = false;
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;

    const finish = (code: number, closeSocket: boolean): void => {
      if (finished) {
        return;
      }
      finished = true;
      retryTimer?.();
      retryTimer = undefined;
      deadlineTimer?.();
      deadlineTimer = undefined;
      const current = socket;
      socket = undefined;
      if (current !== undefined) {
        if (closeSocket) {
          current.destroy();
        } else if (!current.destroyed) {
          current.end();
        }
      }
      const activeReader = reader;
      reader = undefined;
      if (activeReader !== undefined) {
        activeReader.cancel().catch(() => {});
      }
      resolve(code);
    };

    deadlineTimer = clock.after(CONNECT_LIMIT_MS, () => {
      if (!firstByte) {
        stderr(`${NO_ANSWER_TEXT}\n`);
        finish(1, true);
      }
    });

    const scheduleRetry = (): void => {
      if (finished) {
        return;
      }
      retryTimer = clock.after(RETRY_INTERVAL_MS, () => {
        retryTimer = undefined;
        connectOnce();
      });
    };

    const pumpInput = async (connected: Socket): Promise<void> => {
      const inputReader = stdin.getReader();
      reader = inputReader;
      try {
        for (;;) {
          const { done, value } = await inputReader.read();
          if (finished) {
            return;
          }
          if (done) {
            if (reader === inputReader) {
              reader = undefined;
            }
            finish(0, false);
            return;
          }
          if (value.length > 0) {
            await new Promise<void>((resolveWrite, rejectWrite) => {
              connected.write(value, (error) => {
                if (error !== undefined && error !== null) {
                  rejectWrite(error);
                } else {
                  resolveWrite();
                }
              });
            });
          }
          if (finished) {
            return;
          }
        }
      } catch {
        if (!finished) {
          finish(1, true);
        }
      }
    };

    const startPumps = (connected: Socket): void => {
      connected.on("error", () => {
        if (!finished) {
          finish(1, true);
        }
      });
      connected.on("end", () => {
        if (!finished) {
          finish(0, false);
        }
      });
      connected.on("close", () => {
        if (!finished) {
          finish(0, false);
        }
      });
      connected.on("data", (chunk: Buffer) => {
        if (finished) {
          return;
        }
        connected.pause();
        if (!firstByte) {
          firstByte = true;
          deadlineTimer?.();
          deadlineTimer = undefined;
        }
        void stdout(new Uint8Array(chunk)).then(
          () => {
            if (!finished) {
              connected.resume();
            }
          },
          () => {
            if (!finished) {
              finish(1, true);
            }
          },
        );
      });
      void pumpInput(connected);
    };

    const connectOnce = (): void => {
      if (finished) {
        return;
      }
      const attempt = createConnection(socketPath);
      socket = attempt;
      const onConnect = (): void => {
        if (finished) {
          attempt.destroy();
          return;
        }
        attempt.removeListener("error", onConnectError);
        startPumps(attempt);
      };
      const onConnectError = (): void => {
        attempt.removeListener("connect", onConnect);
        if (socket === attempt) {
          socket = undefined;
        }
        attempt.destroy();
        if (!finished) {
          scheduleRetry();
        }
      };
      attempt.once("connect", onConnect);
      attempt.once("error", onConnectError);
    };

    connectOnce();
  });
}
