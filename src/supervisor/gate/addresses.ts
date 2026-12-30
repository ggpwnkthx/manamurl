function parseIpv4(text: string): number | undefined {
  const parts = text.split(".");
  if (parts.length !== 4) return undefined;

  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return undefined;
    if (part.length > 1 && part.startsWith("0")) return undefined;
    const octet = Number(part);
    if (octet > 255) return undefined;
    value = value * 256 + octet;
  }
  return value >>> 0;
}

const IPV4_EXCLUSION: readonly (readonly [network: number, bits: number])[] = [
  // EGR-27
  [0x00000000, 8],
  [0x0a000000, 8],
  [0x64400000, 10],
  [0x7f000000, 8],
  [0xa9fe0000, 16],
  [0xac100000, 12],
  [0xc0000000, 24],
  [0xc0000200, 24],
  [0xc0a80000, 16],
  [0xc6120000, 15],
  [0xc6336400, 24],
  [0xcb007100, 24],
  [0xe0000000, 3],
];

function maskForBits(bits: number): number {
  return bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
}

export function isPublicIpv4(address: number): boolean {
  const value = address >>> 0;
  for (const [network, bits] of IPV4_EXCLUSION) {
    const mask = maskForBits(bits);
    if ((value & mask) >>> 0 === network) return false;
  }
  return true;
}

function parseIpv6Groups(parts: string[], allowIpv4Last: boolean): number[] | undefined {
  const groups: number[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i] ?? "";
    if (part.includes(".")) {
      if (!allowIpv4Last || i !== parts.length - 1) return undefined;
      const ipv4 = parseIpv4(part);
      if (ipv4 === undefined) return undefined;
      groups.push(ipv4 >>> 16, ipv4 & 0xffff);
    } else {
      if (!/^[0-9a-fA-F]{1,4}$/.test(part)) return undefined;
      groups.push(Number.parseInt(part, 16));
    }
  }
  return groups;
}

export function parseIpv6(text: string): bigint | undefined {
  if (text.length === 0 || text.includes("%")) return undefined;
  const doubleColon = text.indexOf("::");
  if (doubleColon !== -1 && text.lastIndexOf("::") !== doubleColon) return undefined;

  let groups: number[];
  if (doubleColon === -1) {
    const parsed = parseIpv6Groups(text.split(":"), true);
    if (parsed === undefined || parsed.length !== 8) return undefined;
    groups = parsed;
  } else {
    const leftText = text.slice(0, doubleColon);
    const rightText = text.slice(doubleColon + 2);
    const left = leftText.length === 0 ? [] : leftText.split(":");
    const right = rightText.length === 0 ? [] : rightText.split(":");
    const leftGroups = parseIpv6Groups(left, false);
    const rightGroups = parseIpv6Groups(right, true);
    if (leftGroups === undefined || rightGroups === undefined) return undefined;
    if (leftGroups.length + rightGroups.length >= 8) return undefined;
    const zeros = new Array<number>(8 - leftGroups.length - rightGroups.length).fill(0);
    groups = [...leftGroups, ...zeros, ...rightGroups];
  }

  let value = 0n;
  for (const group of groups) {
    value = (value << 16n) | BigInt(group);
  }
  return value;
}

const IPV6_EXCLUSION: readonly (readonly [network: bigint, bits: number])[] = [
  // EGR-31
  [0x20010000000000000000000000000000n, 23],
  [0x20010db8000000000000000000000000n, 32],
  [0x20020000000000000000000000000000n, 16],
  [0x3fff0000000000000000000000000000n, 20],
];

function isInIpv6Range(value: bigint, network: bigint, bits: number): boolean {
  const shift = BigInt(128 - bits);
  return value >> shift === network >> shift;
}

export function checkAddress(
  text: string,
): { ok: true } | { ok: false; reason: "private" | "invalid" } {
  const address = parseIpv4(text);
  if (address !== undefined) {
    if (!isPublicIpv4(address)) return { ok: false, reason: "private" };
    return { ok: true };
  }

  const ipv6 = parseIpv6(text);
  if (ipv6 === undefined) return { ok: false, reason: "invalid" };

  if (ipv6 >> 32n === 0xffffn) {
    if (!isPublicIpv4(Number(ipv6 & 0xffffffffn))) return { ok: false, reason: "private" };
    return { ok: true };
  }

  if (ipv6 >> 125n !== 0b001n) return { ok: false, reason: "private" };
  for (const [network, bits] of IPV6_EXCLUSION) {
    if (isInIpv6Range(ipv6, network, bits)) return { ok: false, reason: "private" };
  }
  return { ok: true };
}
