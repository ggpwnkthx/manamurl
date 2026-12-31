import { assertNever } from "../shared/bug";
import { failure, type Outcome, success } from "../shared/outcome";

export type AddressList = () => Outcome<string[]>;

export function windowAddresses(address: string, port: number): string[] {
  const host = address.includes(":") ? `[${address}]` : address;
  const entries = [`127.0.0.1:${port}`, `localhost:${port}`, `${host}:${port}`];
  return [...new Set(entries)];
}

export function checkOrigin(
  headers: Headers,
  addresses: AddressList,
): Outcome<true, "origin-not-permitted"> {
  const list = addresses();
  switch (list.kind) {
    case "failure":
    case "unknown":
      return failure("origin-not-permitted", list.message);
    case "success":
      break;
    default:
      return assertNever(list);
  }

  const permitted = list.value.map((entry) => entry.toLowerCase());
  const host = headers.get("Host");
  if (host === null) {
    return failure("origin-not-permitted", "The Host header is absent.");
  }
  if (!permitted.includes(host.toLowerCase())) {
    return failure("origin-not-permitted", "The Host header is not a permitted address.");
  }

  const origin = headers.get("Origin");
  if (origin === null) {
    return success(true);
  }
  const prefix = "http://";
  if (!origin.startsWith(prefix)) {
    return failure("origin-not-permitted", "The Origin header is not an http address.");
  }
  const entry = origin.slice(prefix.length).toLowerCase();
  if (!permitted.includes(entry)) {
    return failure("origin-not-permitted", "The Origin header is not a permitted address.");
  }
  return success(true);
}
