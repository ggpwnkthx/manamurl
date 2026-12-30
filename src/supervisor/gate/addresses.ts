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

export function checkAddress(
  text: string,
): { ok: true } | { ok: false; reason: "private" | "invalid" } {
  const address = parseIpv4(text);
  if (address === undefined) return { ok: false, reason: "invalid" };
  if (!isPublicIpv4(address)) return { ok: false, reason: "private" };
  return { ok: true };
}
