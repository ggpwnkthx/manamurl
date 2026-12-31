import { assertNever } from "../shared/bug";
import { failure, type Outcome, success } from "../shared/outcome";
import { parseSecret } from "../shared/secret";
import type { TokenState } from "./token";

export type ServerSocket = {
  send(data: string | Uint8Array): void;
  close(code: number, reason: string): void;
};

export type SocketRoute = {
  open(socket: ServerSocket, query: URLSearchParams): void;
  message(socket: ServerSocket, data: string | Uint8Array): void;
  close(socket: ServerSocket): void;
};

export type SocketRoutes = Map<string, SocketRoute>;

const PROTOCOL_NAME = "manamurl";

export function checkProtocols(
  header: string | null,
  token: TokenState,
): Outcome<true, "token-not-valid"> {
  if (token.kind === "closed") {
    return failure("token-not-valid", "The server has no token.");
  }
  if (header === null) {
    return failure("token-not-valid", "The WebSocket subprotocol header is absent.");
  }
  const parts = header.split(",");
  if (parts.length !== 2) {
    return failure("token-not-valid", "The WebSocket subprotocol header is not correct.");
  }
  const name = parts[0]?.trim();
  if (name !== PROTOCOL_NAME) {
    return failure("token-not-valid", "The WebSocket subprotocol header is not correct.");
  }
  const presentedText = parts[1]?.trim();
  const presented = parseSecret(presentedText);
  switch (presented.kind) {
    case "failure":
    case "unknown":
      return failure("token-not-valid", "The server token is absent or not correct.");
    case "success":
      break;
    default:
      return assertNever(presented);
  }
  if (!token.token.equals(presented.value)) {
    return failure("token-not-valid", "The server token is absent or not correct.");
  }
  return success(true);
}
