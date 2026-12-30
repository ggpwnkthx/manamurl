import { expect, test } from "bun:test";
import { checkAddress } from "./addresses";

const EXCLUSION_RANGES = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/3",
];

const parsedRanges = EXCLUSION_RANGES.map((text) => {
  const [networkText, bitsText] = text.split("/");
  const [a, b, c, d] = (networkText ?? "").split(".").map(Number);
  const network = ((a ?? 0) * 256 ** 3 + (b ?? 0) * 256 ** 2 + (c ?? 0) * 256 + (d ?? 0)) >>> 0;
  const bits = Number(bitsText);
  const size = 2 ** (32 - bits);
  return { first: network, last: network + size - 1 };
});

function formatIpv4(value: number): string {
  return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
}

test("EGR-27: the first and the last address of each range are refused", () => {
  for (const range of parsedRanges) {
    for (const address of [formatIpv4(range.first), formatIpv4(range.last)]) {
      expect(checkAddress(address)).toEqual({ ok: false, reason: "private" });
    }
  }
  expect(checkAddress("169.254.169.254")).toEqual({ ok: false, reason: "private" });
});

test("EGR-28: the addresses adjacent to a range are accepted", () => {
  const adjacent = new Set<string>([
    "9.255.255.255",
    "11.0.0.0",
    "172.15.255.255",
    "172.32.0.0",
    "192.167.255.255",
    "192.169.0.0",
  ]);
  for (const range of parsedRanges) {
    if (range.first > 0) adjacent.add(formatIpv4(range.first - 1));
    if (range.last < 0xffffffff) adjacent.add(formatIpv4(range.last + 1));
  }
  for (const address of adjacent) {
    expect(checkAddress(address)).toEqual({ ok: true });
  }
});

test("EGR-32: an invalid address is refused", () => {
  for (const address of ["999.0.0.1", "", "10.1", "0x7f.0.0.1", "010.0.0.1"]) {
    expect(checkAddress(address)).toEqual({ ok: false, reason: "invalid" });
  }
});
