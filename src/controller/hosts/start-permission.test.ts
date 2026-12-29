import { describe, expect, test } from "bun:test";
import { type Known, known, notKnown } from "../../shared/known";
import type { HostRecord } from "../../shared/records/hosts";
import type { EngineFacts } from "./engine-facts";
import type { HostFacts } from "./examination";
import type { HostStatus } from "./host-state";
import type { HostLoad } from "./load";
import { mayStartOn } from "./start-permission";
import type { SystemFacts } from "./system-facts";

function makeFacts(overrides?: {
  engine?: Partial<EngineFacts>;
  system?: Partial<SystemFacts>;
  mark?: Known<string>;
}): HostFacts {
  return {
    engine: {
      kind: "podman",
      version: known("4.9", 100),
      rootless: known(true, 100),
      userNamespace: known(true, 100),
      seccomp: known(true, 100),
      apparmor: known(true, 100),
      selinux: known(false, 100),
      volumeLocation: known("/var/lib/containers", 100),
      remoteClient: known(false, 100),
      ...overrides?.engine,
    },
    system: {
      processor: known("x86_64", 100),
      processors: known(4, 100),
      memoryBytes: known(8_000_000_000, 100),
      system: known("linux", 100),
      podmanAppArmorProfile: known(true, 100),
      maxUserNamespaces: known(1000, 100),
      tunDevice: known("open", 100),
      fuseDevice: known("open", 100),
      kernelSeccomp: known(true, 100),
      appArmorRestrictsUserNamespaces: known("no", 100),
      endsProcessesAtLogout: known(false, 100),
      ...overrides?.system,
    },
    mark: overrides?.mark ?? known("0123456789abcdef0123456789abcdef", 100),
    at: 100,
  };
}

const host: HostRecord = {
  id: "local",
  name: "build",
  logins: true,
  maxWorkspaces: 10,
};

function makeLoad(overrides: Partial<HostLoad> = {}): HostLoad {
  return {
    processorLoad: known(0.1, 100),
    freeMemoryBytes: known(1_000_000_000, 100),
    freeVolumeBytes: known(100_000_000_000, 100),
    startsInProgress: 0,
    failedStarts: 0,
    ...overrides,
  };
}

function makeStatus(overrides: Partial<HostStatus> = {}): HostStatus {
  return {
    state: "online",
    facts: makeFacts(),
    containers: known([], 100),
    load: makeLoad(),
    ...overrides,
  };
}

describe("start permission", () => {
  test("HST-56 HST-57: a host without seccomp gets no workspace", () => {
    const absent = mayStartOn(
      host,
      makeStatus({ facts: makeFacts({ engine: { seccomp: known(false, 100) } }) }),
    );
    expect(absent.kind).toBe("failure");
    if (absent.kind === "failure") {
      expect(absent.reason).toBe("seccomp_absent");
      expect(absent.message).toContain("seccomp");
      expect(absent.message).toContain('"build"');
    }

    const notKnownResult = mayStartOn(
      host,
      makeStatus({ facts: makeFacts({ engine: { seccomp: notKnown("no value") } }) }),
    );
    expect(notKnownResult.kind).toBe("failure");
    if (notKnownResult.kind === "failure") {
      expect(notKnownResult.reason).toBe("seccomp_not_known");
      expect(notKnownResult.message).toContain("seccomp");
      expect(notKnownResult.message).toContain('"build"');
    }
  });

  test("HST-53: a host whose mark is not known gets no workspace", () => {
    const result = mayStartOn(
      host,
      makeStatus({ facts: makeFacts({ mark: notKnown("the mark was not read") }) }),
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("mark_not_known");
    }
  });

  test("HST-43: a load value that is not known does not refuse a start", () => {
    const load = makeLoad({
      processorLoad: notKnown("no processor load"),
      freeMemoryBytes: notKnown("no free memory"),
      freeVolumeBytes: notKnown("no free volume space"),
    });
    const result = mayStartOn(host, makeStatus({ load }));
    expect(result).toEqual({ kind: "success", value: [] });
  });

  test("HST-44: little free space gives a warning before the start", () => {
    const warning = mayStartOn(
      host,
      makeStatus({ load: makeLoad({ freeVolumeBytes: known(4_000_000_000, 100) }) }),
    );
    expect(warning.kind).toBe("success");
    if (warning.kind === "success") {
      expect(warning.value).toHaveLength(1);
      expect(warning.value[0]).toEqual({
        warning: "little_free_space",
        message: 'The host "build" has 4.0 GB of free space for volumes.',
      });
    }

    const enough = mayStartOn(
      host,
      makeStatus({ load: makeLoad({ freeVolumeBytes: known(6_000_000_000, 100) }) }),
    );
    expect(enough).toEqual({ kind: "success", value: [] });

    const atLimit = mayStartOn(
      host,
      makeStatus({ load: makeLoad({ freeVolumeBytes: known(5_000_000_000, 100) }) }),
    );
    expect(atLimit).toEqual({ kind: "success", value: [] });
  });

  test("PRD-26: an engine below its minimum version gets no workspace", () => {
    const result = mayStartOn(
      host,
      makeStatus({
        facts: makeFacts({ engine: { kind: "podman", version: known("4.8", 100) } }),
      }),
    );
    expect(result).toEqual({
      kind: "failure",
      reason: "engine_too_old",
      message:
        'No workspace can start on the host "build". Cause: Podman 4.8 is older than 4.9. Next step: Install a newer engine on the host.',
    });
  });
});
