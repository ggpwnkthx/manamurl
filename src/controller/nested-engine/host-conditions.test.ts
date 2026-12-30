import { expect, test } from "bun:test";
import { known, notKnown } from "../../shared/known";
import { success } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import type { HostFacts } from "../hosts/examination";
import { createWorkspace } from "../lifecycle/create-workspace";
import { decideNestedEngine } from "./host-conditions";

const AT = 1_000;

function goodFacts(): HostFacts {
  return {
    engine: {
      kind: "podman",
      version: known("5.0", AT),
      rootless: known(true, AT),
      userNamespace: known(true, AT),
      seccomp: known(true, AT),
      apparmor: known(true, AT),
      selinux: known(false, AT),
      volumeLocation: known("/var/lib/containers", AT),
      remoteClient: known(false, AT),
    },
    system: {
      processor: known("x86_64", AT),
      processors: known(4, AT),
      memoryBytes: known(8_000_000_000, AT),
      system: known("Ubuntu 24.04", AT),
      podmanAppArmorProfile: known(true, AT),
      maxUserNamespaces: known(1000, AT),
      tunDevice: known("open", AT),
      fuseDevice: known("open", AT),
      kernelSeccomp: known(true, AT),
      appArmorRestrictsUserNamespaces: known("no", AT),
      endsProcessesAtLogout: known(false, AT),
    },
    mark: known("mark", AT),
    at: AT,
  };
}

test("HST-23 HST-24: each bad condition gives not possible and its repair", () => {
  const cases = [
    {
      condition: "user_namespaces" as const,
      repair: "Set this kernel value to a higher number.",
      change: (facts: HostFacts): void => {
        facts.system.maxUserNamespaces = known(0, AT);
      },
    },
    {
      condition: "apparmor" as const,
      repair: "Install the profile of the distribution, or set the restriction to off.",
      change: (facts: HostFacts): void => {
        facts.system.appArmorRestrictsUserNamespaces = known("yes", AT);
        facts.system.podmanAppArmorProfile = known(false, AT);
      },
    },
    {
      condition: "tun" as const,
      repair: "Load the kernel module `tun`.",
      change: (facts: HostFacts): void => {
        facts.system.tunDevice = known("absent", AT);
      },
    },
    {
      condition: "fuse" as const,
      repair: "Load the kernel module `fuse`.",
      change: (facts: HostFacts): void => {
        facts.system.fuseDevice = known("absent", AT);
      },
    },
  ];

  for (const entry of cases) {
    const facts = goodFacts();
    entry.change(facts);
    expect(decideNestedEngine(facts)).toEqual({
      value: "not_possible",
      failed: [{ condition: entry.condition, repair: entry.repair }],
    });
  }

  const both = goodFacts();
  both.system.maxUserNamespaces = known(0, AT);
  both.system.fuseDevice = known("absent", AT);
  expect(decideNestedEngine(both)).toEqual({
    value: "not_possible",
    failed: [
      { condition: "user_namespaces", repair: "Set this kernel value to a higher number." },
      { condition: "fuse", repair: "Load the kernel module `fuse`." },
    ],
  });
});

test("HST-23: a fact that is not readable gives not known", () => {
  const cases = [
    {
      condition: "user_namespaces",
      change: (facts: HostFacts): void => {
        facts.system.maxUserNamespaces = notKnown("max_user_namespaces is absent");
      },
    },
    {
      condition: "apparmor",
      change: (facts: HostFacts): void => {
        facts.system.appArmorRestrictsUserNamespaces = notKnown(
          "apparmor_restricts_user_namespaces is absent",
        );
      },
    },
    {
      condition: "apparmor",
      change: (facts: HostFacts): void => {
        facts.system.appArmorRestrictsUserNamespaces = known("yes", AT);
        facts.system.podmanAppArmorProfile = notKnown("podman_apparmor_profile is absent");
      },
    },
    {
      condition: "tun",
      change: (facts: HostFacts): void => {
        facts.system.tunDevice = notKnown("tun_device is absent");
      },
    },
    {
      condition: "fuse",
      change: (facts: HostFacts): void => {
        facts.system.fuseDevice = notKnown("fuse_device is absent");
      },
    },
  ];

  for (const entry of cases) {
    const facts = goodFacts();
    entry.change(facts);
    const answer = decideNestedEngine(facts);
    expect(answer.value).toBe("not_known");
    if (answer.value === "not_known") {
      expect(answer.cause).toContain(entry.condition);
    }
  }
});

test("HST-26: an engine in a virtual machine gives not known", () => {
  const facts = goodFacts();
  facts.engine.remoteClient = known(true, AT);
  expect(decideNestedEngine(facts)).toEqual({
    value: "not_known",
    cause: "Only a deep examination can tell this.",
  });
});

test("HST-25: a workspace is refused before an object is made", async () => {
  const bench = await makeLifecycleBench();
  try {
    const facts = goodFacts();
    facts.system.fuseDevice = known("absent", bench.clock.now());
    const original = bench.deps.hostOf;
    bench.deps.hostOf = (hostId) => {
      const result = original(hostId);
      if (result.kind !== "success") {
        return result;
      }
      const host = result.value;
      return success({
        ...host,
        status: () => ({ ...host.status(), facts }),
      });
    };

    const result = await createWorkspace(bench.deps, {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "nested workspace",
      values: { nested: true },
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.message).toContain("Load the kernel module");
    }
    expect(bench.engine.calls().some((call) => call[0] === "create")).toBe(false);
    expect(bench.deps.store.list(workspaceKind).length).toBe(0);
  } finally {
    await bench.stop();
  }
});
