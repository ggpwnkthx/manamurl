import { isIPv4 } from "node:net";
import type { Logger } from "../controller/diagnostics/logger";
import { newRequestId } from "../controller/diagnostics/request-errors";
import type { CallTarget } from "../shared/api/method";
import { Bug } from "../shared/bug";
import type { Clock } from "../shared/clock";
import type { IdSource } from "../shared/id-source";
import { failure, type Outcome, success } from "../shared/outcome";
import { refusal } from "./answers";
import { handleCall } from "./calls";
import { type AddressList, checkOrigin, windowAddresses } from "./origin";
import type { TokenState } from "./token";

export const DEFAULT_ADDRESS = "127.0.0.1"; // CMP-11
export const DEFAULT_PORT = 4310; // API-1

export type ServerOptions = {
  address?: string;
  port?: number;
  encryptedRoute?: boolean;
  clock: Clock;
  ids: IdSource;
  logger: Logger;
  token?: TokenState;
  target?: CallTarget;
  addresses?: AddressList;
};

export type RunningServer = {
  address: string;
  port: number;
  url: string;
  stop(): Promise<void>;
};

const NO_CONTROLLER: CallTarget = {
  async call() {
    return failure("function-not-available", "The server has no controller.");
  },
};

function isLoopbackAddress(address: string): boolean {
  if (address === "::1") {
    return true;
  }
  return isIPv4(address) && address.startsWith("127.");
}

function formatUrl(address: string, port: number): string {
  const host = address.includes(":") ? `[${address}]` : address;
  return `http://${host}:${port}`;
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function isAddressInUse(error: unknown): boolean {
  if (errorCode(error) === "EADDRINUSE") {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /EADDRINUSE|address already in use|in use/i.test(message);
}

export async function startServer(
  options: ServerOptions,
): Promise<Outcome<RunningServer, "address-in-use" | "address-not-permitted">> {
  const address = options.address ?? DEFAULT_ADDRESS;
  const port = options.port ?? DEFAULT_PORT;
  const token: TokenState = options.token ?? {
    kind: "closed",
    cause: "The server has no token.",
  };
  const target: CallTarget = options.target ?? NO_CONTROLLER;
  let boundPort = port;
  const addresses: AddressList =
    options.addresses ?? (() => success(windowAddresses(address, boundPort)));

  if (!isLoopbackAddress(address) && options.encryptedRoute !== true) {
    return failure("address-not-permitted", `The address ${address} is not a loopback address.`);
  }

  let server: Bun.Server<undefined>;
  try {
    server = Bun.serve({
      hostname: address,
      port,
      fetch(request) {
        const url = new URL(request.url);
        if (request.method === "GET" && url.pathname === "/health") {
          return new Response("manamurl", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
          });
        }
        const allowed = checkOrigin(request.headers, addresses);
        if (allowed.kind !== "success") {
          return refusal("origin-not-permitted", allowed.message, newRequestId(options.ids));
        }
        if (url.pathname.startsWith("/api/")) {
          return handleCall(request, {
            token,
            target,
            ids: options.ids,
            logger: options.logger,
          });
        }
        return new Response(null, { status: 404 });
      },
    });
  } catch (error) {
    if (isAddressInUse(error)) {
      return failure("address-in-use", `The port ${port} on ${address} is in use.`);
    }
    const message = error instanceof Error ? error.message : String(error);
    return failure("address-not-permitted", `The address ${address} cannot be used: ${message}`);
  }

  const actualPort = server.port;
  if (actualPort === undefined) {
    await server.stop(true);
    throw new Bug("Bun.serve started without a port.");
  }
  boundPort = actualPort;
  const boundAddress = server.hostname ?? address;
  return success({
    address: boundAddress,
    port: actualPort,
    url: formatUrl(boundAddress, actualPort),
    stop: async () => {
      await server.stop(true);
    },
  });
}
