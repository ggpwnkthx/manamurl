import { failure, type Outcome, success } from "../../shared/outcome";

export type RequestHead = {
  method: string;
  destination: { host: string; port: number };
  path: string;
  headers: [string, string][];
  tunnel: boolean;
};

function badRequest(): Outcome<never, "bad_request"> {
  return failure("bad_request", "the request head is not valid");
}

function parsePort(text: string): number | undefined {
  if (text.length === 0 || !/^\d+$/.test(text)) {
    return undefined;
  }
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return undefined;
  }
  return port;
}

function parseHostPort(authority: string): { host: string; port: number } | undefined {
  if (authority.length === 0 || authority.includes("@")) {
    return undefined;
  }
  if (authority.startsWith("[")) {
    const close = authority.indexOf("]");
    if (close === -1) {
      return undefined;
    }
    const host = authority.slice(1, close);
    if (host.length === 0) {
      return undefined;
    }
    const rest = authority.slice(close + 1);
    if (rest.length === 0) {
      return undefined;
    }
    if (!rest.startsWith(":")) {
      return undefined;
    }
    const port = parsePort(rest.slice(1));
    if (port === undefined) {
      return undefined;
    }
    return { host, port };
  }
  const colon = authority.lastIndexOf(":");
  if (colon === -1) {
    return undefined;
  }
  const host = authority.slice(0, colon);
  if (host.length === 0 || host.includes(":")) {
    return undefined;
  }
  const port = parsePort(authority.slice(colon + 1));
  if (port === undefined) {
    return undefined;
  }
  return { host, port };
}

function parseHttpTarget(
  target: string,
): { destination: { host: string; port: number }; path: string } | undefined {
  if (target.slice(0, 7).toLowerCase() !== "http://") {
    return undefined;
  }
  const rest = target.slice(7);
  let end = rest.length;
  for (let index = 0; index < rest.length; index += 1) {
    const char = rest[index];
    if (char === "/" || char === "?") {
      end = index;
      break;
    }
  }
  const authority = rest.slice(0, end);
  const suffix = rest.slice(end);
  if (authority.length === 0 || authority.includes("@")) {
    return undefined;
  }

  let host: string;
  let port = 80;
  if (authority.startsWith("[")) {
    const close = authority.indexOf("]");
    if (close === -1) {
      return undefined;
    }
    host = authority.slice(1, close);
    if (host.length === 0) {
      return undefined;
    }
    const after = authority.slice(close + 1);
    if (after.length > 0) {
      if (!after.startsWith(":")) {
        return undefined;
      }
      const parsed = parsePort(after.slice(1));
      if (parsed === undefined) {
        return undefined;
      }
      port = parsed;
    }
  } else {
    const colon = authority.lastIndexOf(":");
    if (colon === -1) {
      host = authority;
    } else {
      host = authority.slice(0, colon);
      if (host.includes(":")) {
        return undefined;
      }
      const parsed = parsePort(authority.slice(colon + 1));
      if (parsed === undefined) {
        return undefined;
      }
      port = parsed;
    }
    if (host.length === 0) {
      return undefined;
    }
  }

  let path: string;
  if (suffix.length === 0) {
    path = "/";
  } else if (suffix.startsWith("/")) {
    path = suffix;
  } else {
    path = `/${suffix}`;
  }
  return { destination: { host, port }, path };
}

function hasControlCharacter(text: string): boolean {
  for (const char of text) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function hasInvalidBodyHeaders(headers: [string, string][]): boolean {
  let hasTransferEncoding = false;
  let contentLength: bigint | undefined;
  for (const [name, value] of headers) {
    const lower = name.toLowerCase();
    if (lower === "transfer-encoding") {
      hasTransferEncoding = true;
    }
    if (lower === "content-length") {
      if (!/^[0-9]+$/.test(value)) {
        return true;
      }
      const parsed = BigInt(value);
      if (contentLength !== undefined && contentLength !== parsed) {
        return true;
      }
      contentLength = parsed;
    }
  }
  return hasTransferEncoding && contentLength !== undefined;
}

function hasOnlyCrlfEnds(head: string): boolean {
  if (!head.endsWith("\r\n")) {
    return false;
  }
  for (let index = 0; index < head.length; index += 1) {
    const code = head.charCodeAt(index);
    if (code === 0x0d) {
      if (head.charCodeAt(index + 1) !== 0x0a) {
        return false;
      }
    } else if (code === 0x0a) {
      if (head.charCodeAt(index - 1) !== 0x0d) {
        return false;
      }
    }
  }
  return true;
}

export function parseRequestHead(head: string): Outcome<RequestHead, "bad_request"> {
  if (!hasOnlyCrlfEnds(head)) {
    return badRequest();
  }
  let content = head;
  while (content.endsWith("\r\n")) {
    content = content.slice(0, -2);
  }
  if (content.length === 0) {
    return badRequest();
  }
  const lines = content.split("\r\n");
  const firstLine = lines[0] ?? "";
  const firstSpace = firstLine.indexOf(" ");
  if (firstSpace <= 0) {
    return badRequest();
  }
  const method = firstLine.slice(0, firstSpace);
  const afterMethod = firstLine.slice(firstSpace + 1);
  const secondSpace = afterMethod.indexOf(" ");
  const target = secondSpace === -1 ? afterMethod : afterMethod.slice(0, secondSpace);
  if (target.length === 0) {
    return badRequest();
  }

  const headers: [string, string][] = [];
  for (const line of lines.slice(1)) {
    const colon = line.indexOf(":");
    if (colon <= 0) {
      return badRequest();
    }
    if (hasControlCharacter(line)) {
      return badRequest();
    }
    headers.push([line.slice(0, colon), line.slice(colon + 1).trim()]);
  }

  if (hasInvalidBodyHeaders(headers)) {
    return badRequest();
  }

  if (method === "CONNECT") {
    const destination = parseHostPort(target);
    if (destination === undefined) {
      return badRequest();
    }
    return success({
      method,
      destination,
      path: "",
      headers,
      tunnel: true,
    });
  }

  const parsed = parseHttpTarget(target);
  if (parsed === undefined) {
    return badRequest();
  }
  return success({
    method,
    destination: parsed.destination,
    path: parsed.path,
    headers,
    tunnel: false,
  });
}
