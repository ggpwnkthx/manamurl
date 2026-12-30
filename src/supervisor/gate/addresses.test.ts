import { expect, test } from "bun:test";
import { checkAddress, parseIpv6 } from "./addresses";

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

const IPV6_EXCLUSION_RANGES = ["2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20"];

function formatIpv6(value: bigint): string {
  const groups: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    groups.unshift(((value >> BigInt(112 - i * 16)) & 0xffffn).toString(16));
  }
  return groups.join(":");
}

const parsedIpv6Ranges = IPV6_EXCLUSION_RANGES.map((text) => {
  const [networkText, bitsText] = text.split("/");
  const bits = Number(bitsText);
  const first = (networkText ?? "").split("::")[0] ?? "";
  const head = first
    .split(":")
    .filter((part) => part.length > 0)
    .map((part) => BigInt(`0x${part}`));
  const padded = [...head];
  while (padded.length < 8) padded.push(0n);
  let network = 0n;
  for (const group of padded) network = (network << 16n) | group;
  const size = 1n << BigInt(128 - bits);
  const mask = (1n << 128n) - 1n - (size - 1n);
  const start = network & mask;
  return { first: start, last: start + size - 1n };
});

test("EGR-47: equal addresses in different forms have one number", () => {
  const forms = ["2001:db8::1", "2001:0DB8:0:0::1", "2001:0db8:0000:0000:0000:0000:0000:0001"];
  const numbers = forms.map((text) => parseIpv6(text));
  expect(numbers[0]).toBeDefined();
  expect(numbers[1]).toEqual(numbers[0]);
  expect(numbers[2]).toEqual(numbers[0]);
  for (const text of forms) {
    expect(checkAddress(text)).toEqual({ ok: false, reason: "private" });
  }
  for (const text of ["1::2::3", "1:2:3:4:5:6:7:8:9", "fe80::1%eth0"]) {
    expect(checkAddress(text)).toEqual({ ok: false, reason: "invalid" });
  }
  for (const text of ["1.2.3.4::1", "::1.2.3.4:5", "1:2:3:4:5:6:7:1.2.3.4"]) {
    expect(checkAddress(text)).toEqual({ ok: false, reason: "invalid" });
  }
  expect(parseIpv6("0:0:0:0:0:ffff:10.0.0.1")).toEqual(parseIpv6("::ffff:a00:1"));
  expect(checkAddress("0:0:0:0:0:ffff:10.0.0.1")).toEqual({
    ok: false,
    reason: "private",
  });
});

test("EGR-29: mapped addresses get the IPv4 decision", () => {
  expect(checkAddress("::ffff:10.0.0.1")).toEqual({ ok: false, reason: "private" });
  expect(checkAddress("::ffff:a00:1")).toEqual({ ok: false, reason: "private" });
  expect(checkAddress("::ffff:11.0.0.1")).toEqual({ ok: true });
  expect(checkAddress("::ffff:b00:1")).toEqual({ ok: true });
  for (const range of parsedRanges) {
    for (const value of [range.first, range.last]) {
      const plain = formatIpv4(value);
      const mapped = `::ffff:${plain}`;
      expect(checkAddress(mapped)).toEqual(checkAddress(plain));
    }
  }
});

test("EGR-30: ranges outside 2000::/3 are refused", () => {
  for (const address of [
    "::",
    "::1",
    "2::1",
    "fc00::1",
    "fe80::1",
    "ff02::1",
    "64:ff9b::a00:1",
    "4000::1",
  ]) {
    expect(checkAddress(address)).toEqual({ ok: false, reason: "private" });
  }
});

test("EGR-31 EGR-48: the boundaries of each excluded range", () => {
  for (const range of parsedIpv6Ranges) {
    for (const address of [range.first, range.last]) {
      expect(checkAddress(formatIpv6(address))).toEqual({ ok: false, reason: "private" });
    }
  }
  for (const address of ["2001:200::1", "2001:db80::1", "2001:db9::1", "2003::1", "3fff:1000::1"]) {
    expect(checkAddress(address)).toEqual({ ok: true });
  }
});
