import { type ClientRequest, request as httpRequest } from "node:http";
import type { Clock } from "../shared/clock";

const PING_INTERVAL_MS = 500;
const PING_LIMIT_MS = 2000;
const WAIT_LIMIT_MS = 45000; // addition to the specification: link limit 60 s

export type EngineWaitResult = { ready: true } | { ready: false; cause: string };

export function waitForEngine(clock: Clock, address: string): Promise<EngineWaitResult> {
  const url = new URL(`http://${address}/_ping`);
  return new Promise<EngineWaitResult>((resolve) => {
    let finished = false;
    let lastCause = "no answer";
    let attempt: ClientRequest | undefined;
    let attemptTimer: (() => void) | undefined;
    let retryTimer: (() => void) | undefined;
    const cancelTotal = clock.after(WAIT_LIMIT_MS, () => {
      finish({ ready: false, cause: lastCause });
    });

    const finish = (result: EngineWaitResult): void => {
      if (finished) {
        return;
      }
      finished = true;
      cancelTotal();
      retryTimer?.();
      retryTimer = undefined;
      attemptTimer?.();
      attemptTimer = undefined;
      const current = attempt;
      attempt = undefined;
      if (current !== undefined && !current.destroyed) {
        current.destroy();
      }
      resolve(result);
    };

    const poll = (): void => {
      if (finished) {
        return;
      }
      let settledAttempt = false;
      const finishAttempt = (cause: string | undefined): void => {
        if (settledAttempt) {
          return;
        }
        settledAttempt = true;
        attemptTimer?.();
        attemptTimer = undefined;
        const current = attempt;
        attempt = undefined;
        if (current !== undefined && !current.destroyed) {
          current.destroy();
        }
        if (finished) {
          return;
        }
        if (cause === undefined) {
          finish({ ready: true });
          return;
        }
        lastCause = cause;
        retryTimer = clock.after(PING_INTERVAL_MS, () => {
          retryTimer = undefined;
          poll();
        });
      };

      const current = httpRequest(
        {
          hostname: url.hostname,
          port: url.port,
          path: url.pathname,
          method: "GET",
          agent: false,
        },
        (response) => {
          const status = response.statusCode ?? 0;
          if (status !== 200) {
            response.resume();
            finishAttempt(`status ${status}`);
            return;
          }
          let body = "";
          response.setEncoding("utf8");
          response.on("data", (chunk: string) => {
            body += chunk;
          });
          response.on("end", () => {
            finishAttempt(body === "OK" ? undefined : "body not known");
          });
          response.on("error", () => {
            finishAttempt("body not known");
          });
        },
      );
      attempt = current;
      current.on("error", () => {
        finishAttempt("no connection");
      });
      attemptTimer = clock.after(PING_LIMIT_MS, () => {
        finishAttempt("no answer");
      });
      current.end();
    };

    poll();
  });
}
