import { networkInterfaces } from "node:os";
import { systemClock } from "../shared/clock";
import { systemIdSource } from "../shared/id-source";
import { runConnect } from "./connect";
import { runGateCheck } from "./gate/gate-check";
import { runGate } from "./gate/gate-main";
import { startSupervisor } from "./supervisor";
import { Terminals } from "./terminals";

function ipv4Addresses(): string[] {
  const addresses: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    if (entries === undefined) {
      continue;
    }
    for (const entry of entries) {
      if (entry.family === "IPv4") {
        addresses.push(entry.address);
      }
    }
  }
  return addresses;
}

export async function runSupervisorProgram(
  argv: string[],
  env: Record<string, string | undefined>,
): Promise<number> {
  switch (argv[0]) {
    case "connect": {
      return await runConnect({
        socketPath: "/run/manamurl/control.sock",
        stdin: Bun.stdin.stream(),
        stdout: async (bytes) => {
          await new Promise<void>((resolve, reject) => {
            process.stdout.write(bytes, (error) => {
              if (error !== undefined && error !== null) {
                reject(error);
              } else {
                resolve();
              }
            });
          });
        },
        stderr: (text) => {
          process.stderr.write(text);
        },
        clock: systemClock,
      });
    }
    case "gate": {
      const controller = new AbortController();
      const abort = () => {
        controller.abort();
      };
      process.once("SIGTERM", abort);
      try {
        return await runGate(env, {
          clock: systemClock,
          addresses: ipv4Addresses,
          signal: controller.signal,
        });
      } finally {
        process.off("SIGTERM", abort);
      }
    }
    case "gate-check": {
      const address = argv[1];
      if (address === undefined) {
        return 2;
      }
      return await runGateCheck(address, {
        clock: systemClock,
        print: (line) => {
          process.stdout.write(`${line}\n`);
        },
      });
    }
    case "supervisor": {
      const terminals = new Terminals({ clock: systemClock });
      const started = await startSupervisor({
        runDirectory: "/run/manamurl",
        clock: systemClock,
        ids: systemIdSource,
        parts: [terminals],
      });
      if (started.kind !== "success") {
        process.stderr.write(`${started.message}\n`);
        return 1;
      }
      const supervisor = started.value;
      await new Promise<void>((resolve) => {
        process.once("SIGTERM", () => resolve());
      });
      await supervisor.stop();
      await terminals.stop();
      return 0;
    }
    default:
      return 2;
  }
}
