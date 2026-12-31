import { isIPv4 } from "node:net";
import type { Logger } from "../controller/diagnostics/logger";
import { newRequestId, unexpectedError } from "../controller/diagnostics/request-errors";
import type { CallTarget } from "../shared/api/method";
import { assertNever, Bug } from "../shared/bug";
import type { Clock } from "../shared/clock";
import type { IdSource } from "../shared/id-source";
import { failure, type Outcome, success } from "../shared/outcome";
import { refusal } from "./answers";
import { handleCall, reportResponse } from "./calls";
import { type AddressList, checkOrigin, windowAddresses } from "./origin";
import { SignInCodes } from "./sign-in";
import { checkProtocols, type ServerSocket, type SocketRoute, type SocketRoutes } from "./sockets";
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
  sockets?: SocketRoutes;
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

function isJsonContentType(contentType: string | null): boolean {
  if (contentType === null) {
    return false;
  }
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}

function parseLoginCode(raw: string): string | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const code = (value as Record<string, unknown>).code;
  return typeof code === "string" ? code : undefined;
}

function noStoreForSignIn(response: Response, pathname: string): Response {
  if (pathname === "/login" || pathname === "/api/login.code") {
    response.headers.set("Cache-Control", "no-store");
  }
  return response;
}

type LoginDeps = {
  token: TokenState;
  ids: IdSource;
  logger: Logger;
  codes: SignInCodes;
};

async function handleLogin(
  request: Request,
  sourceAddress: string,
  deps: LoginDeps,
): Promise<Response> {
  const requestId = newRequestId(deps.ids);
  const finish = async (response: Response): Promise<Response> => {
    const logged = await reportResponse(response, deps.logger);
    logged.headers.set("Cache-Control", "no-store");
    return logged;
  };

  if (request.method !== "POST") {
    return finish(refusal("verb-not-correct", "The HTTP verb is not POST.", requestId));
  }
  if (!isJsonContentType(request.headers.get("Content-Type"))) {
    return finish(
      refusal("json-not-valid", "The content type is not application/json.", requestId),
    );
  }
  const code = parseLoginCode(await request.text());
  if (code === undefined) {
    return finish(
      refusal("json-not-valid", "The body is not one JSON object with a code.", requestId),
    );
  }
  if (deps.token.kind === "closed") {
    return finish(refusal("file-not-readable", deps.token.cause, requestId));
  }
  const token = deps.token;
  const exchanged = deps.codes.exchange(code, sourceAddress);
  switch (exchanged.kind) {
    case "success": {
      const answer = new Response(JSON.stringify({ token: token.token.reveal() }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
      return finish(answer);
    }
    case "failure": {
      const answer = refusal(exchanged.reason, exchanged.message, requestId);
      if (exchanged.reason === "rate-limit") {
        answer.headers.set("Retry-After", String(deps.codes.retryAfterSeconds(sourceAddress)));
      }
      return finish(answer);
    }
    case "unknown":
      return finish(refusal("result-not-known", exchanged.message, requestId));
    default:
      return assertNever(exchanged);
  }
}

type SocketData = {
  route: SocketRoute;
  query: URLSearchParams;
  path: string;
  socket: ServerSocket | undefined;
};

function serverSocket(ws: Bun.ServerWebSocket<SocketData>): ServerSocket {
  return {
    send(data) {
      ws.send(data);
    },
    close(code, reason) {
      ws.close(code, reason);
    },
  };
}

function socketOf(ws: Bun.ServerWebSocket<SocketData>): ServerSocket {
  const existing = ws.data.socket;
  if (existing !== undefined) {
    return existing;
  }
  const socket = serverSocket(ws);
  ws.data.socket = socket;
  return socket;
}

function handleSocketError(
  logger: Logger,
  ids: IdSource,
  ws: Bun.ServerWebSocket<SocketData>,
  socket: ServerSocket,
  error: unknown,
): void {
  unexpectedError(logger, newRequestId(ids), `The WebSocket ${ws.data.path} failed.`, error);
  socket.close(1011, "internal error");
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
  const codes = new SignInCodes(options.clock, options.ids);
  let boundPort = port;
  const addresses: AddressList =
    options.addresses ?? (() => success(windowAddresses(address, boundPort)));
  const sockets: SocketRoutes = options.sockets ?? new Map<string, SocketRoute>();

  if (!isLoopbackAddress(address) && options.encryptedRoute !== true) {
    return failure("address-not-permitted", `The address ${address} is not a loopback address.`);
  }

  let server: Bun.Server<SocketData>;
  try {
    server = Bun.serve({
      hostname: address,
      port,
      async fetch(request, server) {
        const url = new URL(request.url);
        if (request.method === "GET" && url.pathname === "/health") {
          return new Response("manamurl", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
          });
        }
        const allowed = checkOrigin(request.headers, addresses);
        if (allowed.kind !== "success") {
          const answer = refusal(
            "origin-not-permitted",
            allowed.message,
            newRequestId(options.ids),
          );
          const logged = await reportResponse(answer, options.logger);
          return noStoreForSignIn(logged, url.pathname);
        }
        if (url.pathname.startsWith("/ws/")) {
          const requestId = newRequestId(options.ids);
          const protocols = checkProtocols(request.headers.get("Sec-WebSocket-Protocol"), token);
          if (protocols.kind !== "success") {
            const answer = refusal("token-not-valid", protocols.message, requestId);
            return reportResponse(answer, options.logger);
          }
          const route = sockets.get(url.pathname);
          if (route === undefined) {
            const answer = refusal(
              "method-not-known",
              "The server has no such route or method.",
              requestId,
            );
            return reportResponse(answer, options.logger);
          }
          const upgraded = server.upgrade(request, {
            headers: { "Sec-WebSocket-Protocol": "manamurl" },
            data: { route, query: url.searchParams, path: url.pathname, socket: undefined },
          });
          if (!upgraded) {
            return new Response(null, { status: 400 });
          }
          return;
        }
        if (url.pathname === "/login") {
          const ip = server.requestIP(request);
          const sourceAddress = ip === null ? "" : ip.address;
          return handleLogin(request, sourceAddress, {
            token,
            ids: options.ids,
            logger: options.logger,
            codes,
          });
        }
        if (url.pathname.startsWith("/api/")) {
          return handleCall(request, {
            token,
            target,
            ids: options.ids,
            logger: options.logger,
            codes,
          });
        }
        return new Response(null, { status: 404 });
      },
      websocket: {
        open(ws) {
          const socket = socketOf(ws);
          try {
            ws.data.route.open(socket, ws.data.query);
          } catch (error) {
            handleSocketError(options.logger, options.ids, ws, socket, error);
          }
        },
        message(ws, message) {
          const socket = socketOf(ws);
          try {
            ws.data.route.message(socket, message);
          } catch (error) {
            handleSocketError(options.logger, options.ids, ws, socket, error);
          }
        },
        close(ws) {
          const socket = socketOf(ws);
          try {
            ws.data.route.close(socket);
          } catch (error) {
            handleSocketError(options.logger, options.ids, ws, socket, error);
          }
        },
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
