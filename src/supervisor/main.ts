import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { systemClock } from "../shared/clock";
import { systemIdSource } from "../shared/id-source";
import { failure, type Outcome, success } from "../shared/outcome";
import { runConnect } from "./connect";
import { runGateCheck } from "./gate/gate-check";
import { runGate } from "./gate/gate-main";
import { kernelPart } from "./kernel-part";
import { parseListeners, SupervisorStatus } from "./status";
import { type Supervisor, startSupervisor } from "./supervisor";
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

async function readPorts(): Promise<Outcome<number[], string>> {
  let tcp: string;
  let tcp6: string;
  try {
    [tcp, tcp6] = await Promise.all([
      readFile("/proc/net/tcp", "utf8"),
      readFile("/proc/net/tcp6", "utf8"),
    ]);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return failure("read_failed", "the port table could not be read", text);
  }
  const parsed = parseListeners(tcp, tcp6);
  if (parsed.kind === "success") {
    return success(parsed.value);
  }
  return parsed;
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
      let supervisor: Supervisor | undefined;
      let status: SupervisorStatus | undefined;
      const terminals = new Terminals({
        clock: systemClock,
        onChange: () => {
          status?.terminalsChanged();
        },
      });
      status = new SupervisorStatus({
        clock: systemClock,
        terminals: () => terminals.list(),
        readPorts: readPorts,
        notify: (event, data) => {
          supervisor?.session()?.notify(event, data);
        },
        instance: () => supervisor?.instance ?? "",
      });
      const started = await startSupervisor({
        runDirectory: "/run/manamurl",
        recordPath: "/home/agent/.manamurl/operations.db",
        clock: systemClock,
        ids: systemIdSource,
        parts: [
          terminals,
          status,
          kernelPart(async () => await readFile("/proc/self/status", "utf8")),
        ],
      });
      if (started.kind !== "success") {
        process.stderr.write(`${started.message}\n`);
        return 1;
      }
      supervisor = started.value;
      status.start();
      await new Promise<void>((resolve) => {
        process.once("SIGTERM", () => resolve());
      });
      status.stop();
      await supervisor.stop();
      await terminals.stop();
      return 0;
    }
    default:
      return 2;
  }
}
