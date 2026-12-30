import type { RequestHead } from "./request-head";

const REMOVED_HEADERS = new Set([
  "host",
  "proxy-authorization",
  "proxy-connection",
  "connection",
  "keep-alive",
  "te",
  "upgrade",
]);

export function forwardHead(request: RequestHead): string {
  const connectionTokens = new Set<string>();
  for (const [name, value] of request.headers) {
    if (name.toLowerCase() !== "connection") {
      continue;
    }
    for (const token of value.split(",")) {
      const normalized = token.trim().toLowerCase();
      if (normalized.length > 0) {
        connectionTokens.add(normalized);
      }
    }
  }

  const rawHost = request.destination.host;
  const host = rawHost.includes(":") ? `[${rawHost}]` : rawHost;
  const hostValue = request.destination.port === 80 ? host : `${host}:${request.destination.port}`;

  const lines = [`${request.method} ${request.path} HTTP/1.1`, `Host: ${hostValue}`];
  for (const [name, value] of request.headers) {
    const lower = name.toLowerCase();
    if (REMOVED_HEADERS.has(lower) || connectionTokens.has(lower)) {
      continue;
    }
    lines.push(`${name}: ${value}`);
  }
  lines.push("Connection: close");
  return `${lines.join("\r\n")}\r\n\r\n`;
}
