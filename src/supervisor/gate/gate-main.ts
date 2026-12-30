import { z } from "zod";
import type { Clock } from "../../shared/clock";

const GATE_PORT = 3128; // EGR-8
const ADDRESS_POLL_INTERVAL_MS = 200;
const FORBIDDEN_RESPONSE =
  "HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n";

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

function rulesAreValid(text: string | undefined): boolean {
  if (text === undefined || text.length === 0) {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return rulesSchema.safeParse(parsed).success;
  } catch {
    return false;
  }
}

function refuseStart(name: string): number {
  process.stderr.write(`manamurl gate: ${name} is not valid\n`);
  return 1;
}

function startListener(address: string) {
  return Bun.listen({
    hostname: address,
    port: GATE_PORT,
    socket: {
      data(socket) {
        socket.end(FORBIDDEN_RESPONSE);
      },
    },
  });
}

export async function runGate(
  env: Record<string, string | undefined>,
  deps: GateDeps,
): Promise<number> {
  if (!rulesAreValid(env.MANAMURL_GATE_RULES)) {
    return refuseStart("MANAMURL_GATE_RULES");
  }
  const subnet = parseSubnet(env.MANAMURL_GATE_SUBNET);
  if (subnet === undefined) {
    return refuseStart("MANAMURL_GATE_SUBNET");
  }

  return await new Promise<number>((resolveGate) => {
    let listener: ReturnType<typeof startListener> | undefined;
    let currentAddress: string | undefined;
    let cancelTimer: (() => void) | undefined;
    let finished = false;

    const stopListener = () => {
      if (listener !== undefined) {
        listener.stop(true);
        listener = undefined;
      }
      currentAddress = undefined;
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
      if (nextAddress !== currentAddress) {
        stopListener();
        if (nextAddress !== undefined) {
          listener = startListener(nextAddress);
          currentAddress = nextAddress;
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
