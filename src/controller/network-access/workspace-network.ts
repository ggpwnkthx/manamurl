import { assertNever, Bug } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import { CAUSE_TEXT, failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostEngine, HostEngineFacts, HostEngineRefusal } from "../containers/host-engine";

export type NetworkReason = "no_free_subnet" | "bad_version" | HostEngineRefusal;

type Range = { readonly start: number; readonly end: number };

function parseIpv4(text: string): number | undefined {
  const parts = text.split(".");
  if (parts.length !== 4) {
    return undefined;
  }
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return undefined;
    }
    const number = Number(part);
    if (number > 255) {
      return undefined;
    }
    value = value * 256 + number;
  }
  return value;
}

function subnetRange(text: string): Range | undefined {
  const parts = text.split("/");
  if (parts.length !== 2) {
    return undefined;
  }
  const address = parts[0];
  const prefixText = parts[1];
  if (address === undefined || prefixText === undefined || !/^\d{1,2}$/.test(prefixText)) {
    return undefined;
  }
  const prefix = Number(prefixText);
  if (prefix < 0 || prefix > 32) {
    return undefined;
  }
  const base = parseIpv4(address);
  if (base === undefined) {
    return undefined;
  }
  const size = 2 ** (32 - prefix);
  const start = Math.floor(base / size) * size;
  return { start, end: start + size - 1 };
}

function overlaps(first: Range, second: Range): boolean {
  return first.start <= second.end && second.start <= first.end;
}

export function randomSubnet(ids: IdSource): string {
  const bytes = ids.randomBytes(2);
  const index = (((bytes[0] ?? 0) << 8) | (bytes[1] ?? 0)) & 0x0fff;
  const third = index >> 4;
  const fourth = (index & 0x0f) * 16;
  return `10.213.${third}.${fourth}/28`;
}

export function addressAt(subnet: string, offset: number): string {
  const address = subnet.split("/")[0];
  const base = address === undefined ? undefined : parseIpv4(address);
  if (base === undefined) {
    throw new Bug(`the subnet ${subnet} is not an IPv4 subnet`);
  }
  const value = base + offset;
  if (value < 0 || value > 0xffffffff) {
    throw new Bug(`the address offset ${offset} is not in ${subnet}`);
  }
  const first = Math.floor(value / 16777216) % 256;
  const second = Math.floor(value / 65536) % 256;
  const third = Math.floor(value / 256) % 256;
  const fourth = value % 256;
  return `${first}.${second}.${third}.${fourth}`;
}

function readDockerVersion(version: string): { major: number; minor: number } | undefined {
  const parts = version.split(".");
  if (parts.length < 2) {
    return undefined;
  }
  const majorText = parts[0];
  const minorText = parts[1];
  if (majorText === undefined || minorText === undefined) {
    return undefined;
  }
  if (!/^\d+$/.test(majorText) || !/^\d+$/.test(minorText)) {
    return undefined;
  }
  return { major: Number(majorText), minor: Number(minorText) };
}

export function networkCreateArgs(
  facts: HostEngineFacts,
  input: {
    name: string;
    subnet: string;
    internal: boolean;
    labels: Record<string, string>;
  },
): Outcome<string[], "bad_version"> {
  const args = ["network", "create", "--driver", "bridge", "--subnet", input.subnet];
  for (const [key, value] of Object.entries(input.labels)) {
    args.push("--label", `${key}=${value}`);
  }
  if (input.internal) {
    args.push("--internal");
    if (facts.engine === "podman") {
      args.push("--disable-dns");
    } else if (facts.engine === "docker") {
      const version = readDockerVersion(facts.version);
      if (version === undefined) {
        return failure("bad_version", "the Docker version is not readable");
      }
      if (version.major > 27 || (version.major === 27 && version.minor >= 1)) {
        args.push("--opt", "com.docker.network.bridge.gateway_mode_ipv4=isolated");
      }
    } else {
      return assertNever(facts.engine);
    }
  }
  args.push(input.name);
  return success(args);
}

function readSubnets(
  engine: "podman" | "docker",
  item: unknown,
): { readonly ok: true; readonly subnets: string[] } | { readonly ok: false } {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return { ok: false };
  }
  const record = item as Record<string, unknown>;
  if (engine === "podman") {
    const raw = record.subnets;
    if (raw === undefined) {
      return { ok: true, subnets: [] };
    }
    if (!Array.isArray(raw)) {
      return { ok: false };
    }
    const subnets: string[] = [];
    for (const entry of raw) {
      if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
        return { ok: false };
      }
      const subnet = (entry as Record<string, unknown>).subnet;
      if (typeof subnet !== "string") {
        return { ok: false };
      }
      subnets.push(subnet);
    }
    return { ok: true, subnets };
  }
  const ipam = record.IPAM;
  if (ipam === undefined) {
    return { ok: true, subnets: [] };
  }
  if (typeof ipam !== "object" || ipam === null || Array.isArray(ipam)) {
    return { ok: false };
  }
  const config = (ipam as Record<string, unknown>).Config;
  if (config === undefined) {
    return { ok: true, subnets: [] };
  }
  if (!Array.isArray(config)) {
    return { ok: false };
  }
  const subnets: string[] = [];
  for (const entry of config) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      return { ok: false };
    }
    const subnet = (entry as Record<string, unknown>).Subnet;
    if (subnet === undefined) {
      continue;
    }
    if (typeof subnet !== "string") {
      return { ok: false };
    }
    subnets.push(subnet);
  }
  return { ok: true, subnets };
}

function readFailureUnknown(result: {
  readonly kind: "failure";
  readonly message: string;
  readonly externalText?: string;
}): Outcome<never, never> {
  return unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, result.externalText);
}

export async function createNetwork(
  engine: HostEngine,
  ids: IdSource,
  input: {
    name: string;
    internal: boolean;
    labels: (subnet: string) => Record<string, string>;
  },
): Promise<Outcome<{ name: string; subnet: string }, NetworkReason>> {
  const listed = await engine.read(["network", "ls", "--format", "{{.Name}}"]);
  switch (listed.kind) {
    case "failure":
      return readFailureUnknown(listed);
    case "unknown":
      return unknown(listed.cause, listed.message, listed.externalText);
    case "success":
      break;
    default:
      return assertNever(listed);
  }

  const names = listed.value.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const used: Range[] = [];
  for (const name of names) {
    const inspected = await engine.inspect("network", name);
    switch (inspected.kind) {
      case "failure":
        return readFailureUnknown(inspected);
      case "unknown":
        return unknown(inspected.cause, inspected.message, inspected.externalText);
      case "success": {
        if (!inspected.value.found) {
          break;
        }
        const parsed = readSubnets(engine.facts.engine, inspected.value.item);
        if (!parsed.ok) {
          return unknown("bad_answer", CAUSE_TEXT.bad_answer);
        }
        for (const subnet of parsed.subnets) {
          const range = subnetRange(subnet);
          if (range !== undefined) {
            used.push(range);
          }
        }
        break;
      }
      default:
        return assertNever(inspected);
    }
  }

  let subnet: string | undefined;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = randomSubnet(ids);
    const range = subnetRange(candidate);
    if (range !== undefined && !used.some((other) => overlaps(range, other))) {
      subnet = candidate;
      break;
    }
  }
  if (subnet === undefined) {
    for (let index = 0; index < 4096; index += 1) {
      const third = index >> 4;
      const fourth = (index & 0x0f) * 16;
      const candidate = `10.213.${third}.${fourth}/28`;
      const range = subnetRange(candidate);
      if (range !== undefined && !used.some((other) => overlaps(range, other))) {
        subnet = candidate;
        break;
      }
    }
  }
  if (subnet === undefined) {
    return failure("no_free_subnet", "there is no free /28 subnet in 10.213.0.0/16");
  }

  const args = networkCreateArgs(engine.facts, {
    name: input.name,
    subnet,
    internal: input.internal,
    labels: input.labels(subnet),
  });
  switch (args.kind) {
    case "failure":
      return args;
    case "unknown":
      return unknown(args.cause, args.message, args.externalText);
    case "success":
      break;
    default:
      return assertNever(args);
  }

  const changed = await engine.change(args.value);
  switch (changed.kind) {
    case "failure":
      return changed;
    case "success":
      return success({ name: input.name, subnet });
    case "unknown": {
      const inspected = await engine.inspect("network", input.name);
      if (inspected.kind === "success" && inspected.value.found) {
        const parsed = readSubnets(engine.facts.engine, inspected.value.item);
        if (parsed.ok && parsed.subnets.includes(subnet)) {
          return success({ name: input.name, subnet });
        }
      }
      return changed;
    }
    default:
      return assertNever(changed);
  }
}
