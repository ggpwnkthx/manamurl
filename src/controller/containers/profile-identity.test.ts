import { expect, test } from "bun:test";
import { success, unknown } from "../../shared/outcome";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { checkProfileIdentity, sameProfile } from "./profile-identity";
import type { FlatProfile } from "./seccomp-profile";
import { profileFor } from "./seccomp-profile";

function workspaceProfile(): FlatProfile {
  const result = profileFor("workspace", "x86_64");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

function podmanConfig(profile: unknown): string {
  return JSON.stringify({ linux: { seccomp: profile } });
}

function podmanEngine(config: string) {
  return makeRecordingEngine((call) => {
    if (call.method === "readHostFile") {
      return success(config);
    }
    throw new Error(`unexpected call ${call.method}`);
  });
}

test("ISO-40: the same rules in a different sequence are equal", () => {
  const expected = workspaceProfile();
  const copy: FlatProfile = {
    ...expected,
    architectures: [...expected.architectures],
    syscalls: [...expected.syscalls].reverse().map((rule) => ({
      ...rule,
      names: [...rule.names].reverse(),
      errnoRet: rule.errnoRet ?? 1,
      ...(rule.args === undefined
        ? {}
        : { args: rule.args.map((arg) => ({ ...arg, valueTwo: arg.valueTwo ?? 0 })) }),
    })),
  };

  expect(sameProfile(copy, expected)).toBe(true);
});

test("ISO-40: one different rule is refused", async () => {
  const base = workspaceProfile();
  const report = { OCIConfigPath: "/run/containers/storage/config.json" };

  const withoutOneName = {
    ...base,
    syscalls: base.syscalls.map((rule, index) =>
      index === base.syscalls.findIndex((entry) => entry.names.length > 1)
        ? { ...rule, names: rule.names.slice(1) }
        : rule,
    ),
  };
  const changedAction = {
    ...base,
    syscalls: base.syscalls.map((rule, index) =>
      index === 0
        ? {
            ...rule,
            action: rule.action === "SCMP_ACT_ALLOW" ? "SCMP_ACT_ERRNO" : "SCMP_ACT_ALLOW",
          }
        : rule,
    ),
  };
  const changedArgument = {
    ...base,
    syscalls: base.syscalls.map((rule, index) => {
      if (index !== base.syscalls.findIndex((entry) => entry.args !== undefined)) {
        return rule;
      }
      const args = rule.args ?? [];
      const first = args[0];
      if (first === undefined) {
        return rule;
      }
      return { ...rule, args: [{ ...first, value: first.value + 1 }, ...args.slice(1)] };
    }),
  };
  const moreArchitectures = {
    ...base,
    architectures: [...base.architectures, "SCMP_ARCH_PPC"],
  };

  for (const profile of [withoutOneName, changedAction, changedArgument, moreArchitectures]) {
    const engine = podmanEngine(podmanConfig(profile));
    const result = await checkProfileIdentity(engine, "workspace", report);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("different_profile");
    }
  }
});

test("ISO-40: absent evidence is refused", async () => {
  const complete = podmanConfig(workspaceProfile());

  const withoutPath = await checkProfileIdentity(podmanEngine(complete), "workspace", {});
  expect(withoutPath.kind).toBe("failure");
  if (withoutPath.kind === "failure") {
    expect(withoutPath.reason).toBe("no_evidence");
  }

  const withoutSeccomp = await checkProfileIdentity(
    podmanEngine(JSON.stringify({ linux: {} })),
    "workspace",
    { OCIConfigPath: "/run/config.json" },
  );
  expect(withoutSeccomp.kind).toBe("failure");
  if (withoutSeccomp.kind === "failure") {
    expect(withoutSeccomp.reason).toBe("no_evidence");
  }

  const withUnknownKey = await checkProfileIdentity(
    podmanEngine(podmanConfig({ ...workspaceProfile(), listenerPath: "/run/listener.sock" })),
    "workspace",
    { OCIConfigPath: "/run/config.json" },
  );
  expect(withUnknownKey.kind).toBe("failure");
  if (withUnknownKey.kind === "failure") {
    expect(withUnknownKey.reason).toBe("no_evidence");
  }

  const unknownRead = makeRecordingEngine((call) => {
    if (call.method === "readHostFile") {
      return unknown("no_answer", "no file answer");
    }
    throw new Error(`unexpected call ${call.method}`);
  });
  const lost = await checkProfileIdentity(unknownRead, "workspace", {
    OCIConfigPath: "/run/config.json",
  });
  expect(lost.kind).toBe("unknown");

  const dockerUnconfined = makeRecordingEngine(
    () => {
      throw new Error("unexpected read");
    },
    { engine: "docker" },
  );
  const unconfined = await checkProfileIdentity(dockerUnconfined, "workspace", {
    HostConfig: { SecurityOpt: ["seccomp=unconfined"] },
  });
  expect(unconfined.kind).toBe("failure");
  if (unconfined.kind === "failure") {
    expect(unconfined.reason).toBe("no_evidence");
  }
});
