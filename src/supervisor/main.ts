import { networkInterfaces } from "node:os";
import { systemClock } from "../shared/clock";
import { runGateCheck } from "./gate/gate-check";
import { runGate } from "./gate/gate-main";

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
    default:
      return 2;
  }
}
