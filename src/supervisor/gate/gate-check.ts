import { connect, type Socket } from "node:net";
import type { Clock } from "../../shared/clock";

// EGR-52 (addition to the specification)
export const GATE_CHECK_LIMIT_MS = 2000;

const GATE_PORT = 3128; // EGR-8

export type GateCheckDeps = {
  clock: Clock;
  print: (line: string) => void;
};

function isOkayFirstLine(line: string): boolean {
  return /^HTTP\/1\.1 400(?: |$)/.test(line);
}

export async function runGateCheck(address: string, deps: GateCheckDeps): Promise<number> {
  return await new Promise<number>((resolveCheck) => {
    let settled = false;
    let response = "";
    const socket: Socket = connect({ host: address, port: GATE_PORT });

    const finish = (code: number, line: string): void => {
      if (settled) {
        return;
      }
      settled = true;
      cancelTimer();
      socket.destroy();
      deps.print(line);
      resolveCheck(code);
    };

    const cancelTimer = deps.clock.after(GATE_CHECK_LIMIT_MS, () => {
      finish(1, "no answer in 2 seconds");
    });

    const checkResponse = (): void => {
      const lineEnd = response.search(/\r?\n/);
      if (lineEnd === -1) {
        return;
      }
      const firstLine = response.slice(0, lineEnd);
      if (isOkayFirstLine(firstLine)) {
        finish(0, "answers");
      } else {
        finish(1, `the answer is not 400: ${firstLine}`);
      }
    };

    socket.once("connect", () => {
      if (!settled) {
        socket.write("GET / HTTP/1.1\r\n\r\n");
      }
    });
    socket.on("data", (chunk: Buffer) => {
      if (settled) {
        return;
      }
      response += chunk.toString("utf8");
      checkResponse();
    });
    socket.once("end", () => {
      if (settled) {
        return;
      }
      const lineEnd = response.search(/\r?\n/);
      const firstLine = lineEnd === -1 ? response : response.slice(0, lineEnd);
      if (response.length === 0 || firstLine.length === 0) {
        finish(1, "the connection ended without an answer");
      } else if (isOkayFirstLine(firstLine)) {
        finish(0, "answers");
      } else {
        finish(1, `the answer is not 400: ${firstLine}`);
      }
    });
    socket.once("error", (error) => {
      finish(1, error instanceof Error ? error.message : String(error));
    });
  });
}
