import * as dns from "node:dns";
import { connect as netConnect, type Socket } from "node:net";
import { z } from "zod";
import type { Clock } from "../../shared/clock";
import type { GateRules } from "../../shared/gate-rules";
import { type Outcome, success, unknown } from "../../shared/outcome";
import { type GateLogLine, type ProxyServer, startProxy } from "./proxy";

const GATE_PORT = 3128; // EGR-8
const ADDRESS_POLL_INTERVAL_MS = 200;

export type GateDeps = {
  clock: Clock;
  addresses: () => string[];
  signal: AbortSignal;
};

const rulesSchema = z.union([
  z.object({ mode: z.literal("public") }).strict(),
  z.object({ mode: z.literal("allowlist"), allow: z.array(z.string()) }).strict(),
]);

type Subnet = {
  network: number;
  mask: number;
};

function parseIPv4(text: string): number | undefined {
  const parts = text.split(".");
  if (parts.length !== 4) {
    return undefined;
  }
  let value = 0;
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) {
      return undefined;
    }
    const octet = Number(part);
    if (octet > 255) {
      return undefined;
    }
    value = value * 256 + octet;
  }
  return value >>> 0;
}

function parseSubnet(text: string | undefined): Subnet | undefined {
  if (text === undefined || text.length === 0) {
    return undefined;
  }
  const parts = text.split("/");
  if (parts.length !== 2) {
    return undefined;
  }
  const addressText = parts[0];
  const prefixText = parts[1];
  if (addressText === undefined || prefixText === undefined) {
    return undefined;
  }
  if (!/^(0|[1-9]\d?)$/.test(prefixText)) {
    return undefined;
  }
  const prefix = Number(prefixText);
  if (prefix > 32) {
    return undefined;
  }
  const address = parseIPv4(addressText);
  if (address === undefined) {
    return undefined;
  }
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return { network: (address & mask) >>> 0, mask };
}

function isAddressInSubnet(addressText: string, subnet: Subnet): boolean {
  const address = parseIPv4(addressText);
  if (address === undefined) {
    return false;
  }
  return (address & subnet.mask) >>> 0 === subnet.network;
}

function parseRules(text: string | undefined): GateRules | undefined {
  if (text === undefined || text.length === 0) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    const result = rulesSchema.safeParse(parsed);
    if (!result.success) {
      return undefined;
    }
    return result.data;
  } catch {
    return undefined;
  }
}

function refuseStart(name: string): number {
  process.stderr.write(`manamurl gate: ${name} is not valid\n`);
  return 1;
}

async function resolveName(name: string): Promise<Outcome<string[]>> {
  try {
    const answers = await dns.promises.lookup(name, { all: true });
    return success(answers.map((answer) => answer.address));
  } catch (error) {
    return unknown("bad_answer", "the name could not be resolved", String(error));
  }
}

function connectToAddress(address: string, port: number): Promise<Outcome<Socket>> {
  return new Promise((resolveConnect) => {
    const socket = netConnect({ host: address, port });
    let settled = false;
    socket.once("connect", () => {
      if (settled) {
        return;
      }
      settled = true;
      resolveConnect(success(socket));
    });
    socket.once("error", (error) => {
      if (settled) {
        socket.destroy();
        return;
      }
      settled = true;
      socket.destroy();
      resolveConnect(
        unknown("connection_lost", "the gate could not connect to the destination", String(error)),
      );
    });
  });
}

function writeLog(line: GateLogLine): void {
  process.stdout.write(`${JSON.stringify(line)}\n`);
}

export async function runGate(
  env: Record<string, string | undefined>,
  deps: GateDeps,
): Promise<number> {
  const rules = parseRules(env.MANAMURL_GATE_RULES);
  if (rules === undefined) {
    return refuseStart("MANAMURL_GATE_RULES");
  }
  const subnet = parseSubnet(env.MANAMURL_GATE_SUBNET);
  if (subnet === undefined) {
    return refuseStart("MANAMURL_GATE_SUBNET");
  }

  return await new Promise<number>((resolveGate) => {
    let proxy: ProxyServer | undefined;
    let currentAddress: string | undefined;
    let pendingAddress: string | undefined;
    let generation = 0;
    let cancelTimer: (() => void) | undefined;
    let finished = false;

    const stopListener = () => {
      generation += 1;
      pendingAddress = undefined;
      currentAddress = undefined;
      const old = proxy;
      proxy = undefined;
      if (old !== undefined) {
        void old.close();
      }
    };

    const startListener = (address: string) => {
      generation += 1;
      const listenerGeneration = generation;
      pendingAddress = address;
      const server = startProxy({
        rules,
        resolve: resolveName,
        connect: connectToAddress,
        log: writeLog,
        clock: deps.clock,
      });
      proxy = server;
      void server.listen(address, GATE_PORT).then((result) => {
        if (listenerGeneration !== generation) {
          void server.close();
          return;
        }
        pendingAddress = undefined;
        if (result.kind !== "success") {
          if (proxy === server) {
            proxy = undefined;
          }
          currentAddress = undefined;
          void server.close();
          return;
        }
        currentAddress = address;
      });
    };

    const finish = () => {
      if (finished) {
        return;
      }
      finished = true;
      cancelTimer?.();
      cancelTimer = undefined;
      stopListener();
      deps.signal.removeEventListener("abort", finish);
      resolveGate(0);
    };

    const readAddresses = () => {
      if (finished) {
        return;
      }
      const nextAddress = deps.addresses().find((address) => isAddressInSubnet(address, subnet));
      if (nextAddress !== currentAddress && nextAddress !== pendingAddress) {
        stopListener();
        if (nextAddress !== undefined) {
          startListener(nextAddress);
        }
      }
      cancelTimer = deps.clock.after(ADDRESS_POLL_INTERVAL_MS, readAddresses);
    };

    if (deps.signal.aborted) {
      resolveGate(0);
      return;
    }
    deps.signal.addEventListener("abort", finish, { once: true });
    readAddresses();
  });
}
