import { expect, test } from "bun:test";
import { known, notKnown } from "../../shared/known";
import type { EngineFacts } from "../hosts/engine-facts";
import type { HostFacts } from "../hosts/examination";
import type { SystemFacts } from "../hosts/system-facts";
import { type SubordinateRange, subordinateRanges } from "./subordinate-ids";

const ENGINE: EngineFacts = {
  kind: "podman",
  version: notKnown("test"),
  rootless: notKnown("test"),
  userNamespace: notKnown("test"),
  seccomp: notKnown("test"),
  apparmor: notKnown("test"),
  selinux: notKnown("test"),
  volumeLocation: notKnown("test"),
  remoteClient: notKnown("test"),
};

const SYSTEM: SystemFacts = {
  processor: notKnown("test"),
  processors: notKnown("test"),
  memoryBytes: notKnown("test"),
  system: notKnown("test"),
  podmanAppArmorProfile: notKnown("test"),
  maxUserNamespaces: notKnown("test"),
  tunDevice: notKnown("test"),
  fuseDevice: notKnown("test"),
  kernelSeccomp: notKnown("test"),
  appArmorRestrictsUserNamespaces: notKnown("test"),
  endsProcessesAtLogout: notKnown("test"),
};

function hostFacts(engine: Partial<EngineFacts>): HostFacts {
  return {
    engine: { ...ENGINE, ...engine },
    system: SYSTEM,
    mark: notKnown("test"),
    at: 1,
  };
}

function inRange(ranges: readonly SubordinateRange[], value: number): boolean {
  return ranges.some((range) => value >= range.first && value < range.first + range.count);
}

test("NST-15: a host with a user namespace gets two ranges", () => {
  const result = subordinateRanges(hostFacts({ rootless: known(true, 1) }));
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    return;
  }
  const ranges = result.value;
  expect(ranges.length).toBe(2);
  expect(ranges.map((range) => range.first + range.count - 1)).toEqual([58999, 65535]);
  expect(inRange(ranges, 0)).toBe(false);
  expect(inRange(ranges, 59000)).toBe(false);
});

test("NST-16: a host without a user namespace gets the high range", () => {
  const result = subordinateRanges(
    hostFacts({ rootless: known(false, 1), userNamespace: known(false, 1) }),
  );
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    return;
  }
  expect(result.value.length).toBe(1);
  const range = result.value[0];
  expect(range?.first).toBe(2000000000);
  expect((range?.first ?? 0) + (range?.count ?? 0) - 1).toBe(2000065535);
});

test("NST-16: a fact that is not known gives no range", () => {
  const result = subordinateRanges(hostFacts({ rootless: known(false, 1) }));
  expect(result.kind).toBe("failure");
  if (result.kind !== "failure") {
    return;
  }
  expect(result.reason).toBe("not_known");
});
