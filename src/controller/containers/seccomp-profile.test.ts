import { expect, test } from "bun:test";
import { decideCall, ENGINE_CALLS, type FlatProfile, profileFor } from "./seccomp-profile";

function workspaceProfile(architecture: "x86_64" | "arm64"): FlatProfile {
  const result = profileFor("workspace", architecture);
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

function engineProfile(architecture: "x86_64" | "arm64"): FlatProfile {
  const result = profileFor("engine", architecture);
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

function allNames(profile: FlatProfile): Set<string> {
  const names = new Set<string>();
  for (const rule of profile.syscalls) {
    for (const name of rule.names) {
      names.add(name);
    }
  }
  return names;
}

function unconditionalCalls(profile: FlatProfile): Set<string> {
  const permitted = new Set<string>();
  for (const name of allNames(profile)) {
    if (
      decideCall(profile, name, [0]).action === "SCMP_ACT_ALLOW" &&
      decideCall(profile, name, [0x7e020000]).action === "SCMP_ACT_ALLOW"
    ) {
      permitted.add(name);
    }
  }
  return permitted;
}

test("ISO-7: the profile refuses the calls that change the isolation", () => {
  const profile = workspaceProfile("x86_64");
  const blocked = [
    "unshare",
    "setns",
    "mount",
    "umount",
    "umount2",
    "pivot_root",
    "chroot",
    "mount_setattr",
    "move_mount",
    "open_tree",
    "sethostname",
    "setdomainname",
    "bpf",
    "keyctl",
    "perf_event_open",
    "fsopen",
    "fsconfig",
    "fsmount",
    "fspick",
    "reboot",
    "kexec_load",
    "kexec_file_load",
    "init_module",
    "finit_module",
    "delete_module",
    "settimeofday",
    "stime",
    "clock_settime",
    "clock_settime64",
    "adjtimex",
    "clock_adjtime",
    "clock_adjtime64",
    "syslog",
    "pidfd_getfd",
    "fanotify_init",
    "userfaultfd",
  ];
  for (const name of blocked) {
    expect(decideCall(profile, name, [])).toEqual({ action: "SCMP_ACT_ERRNO", errnoRet: 1 });
  }
});

test("ISO-7: clone is permitted only without namespace flags", () => {
  const profile = workspaceProfile("x86_64");
  expect(decideCall(profile, "clone", [0x11])).toEqual({
    action: "SCMP_ACT_ALLOW",
    errnoRet: 1,
  });
  const mask = 0x7e020000;
  for (let bit = 0; bit < 31; bit++) {
    const flag = 1 << bit;
    if ((mask & flag) !== 0) {
      expect(decideCall(profile, "clone", [(0x11 | flag) >>> 0])).toEqual({
        action: "SCMP_ACT_ERRNO",
        errnoRet: 1,
      });
    }
  }
  expect(decideCall(profile, "clone3", [])).toEqual({
    action: "SCMP_ACT_ERRNO",
    errnoRet: 38,
  });
});

test("ISO-7: ordinary programs keep their calls", () => {
  const profile = workspaceProfile("x86_64");
  const allowed = [
    "read",
    "openat",
    "mmap",
    "execve",
    "futex",
    "kill",
    "pipe2",
    "connect",
    "ptrace",
  ];
  for (const name of allowed) {
    expect(decideCall(profile, name, []).action).toBe("SCMP_ACT_ALLOW");
  }
  for (const domain of [1, 2, 10]) {
    expect(decideCall(profile, "socket", [domain]).action).toBe("SCMP_ACT_ALLOW");
  }
  expect(decideCall(profile, "socket", [40]).action).toBe("SCMP_ACT_ERRNO");
});

test("ISO-7: each processor type has its own rules", () => {
  const x86 = workspaceProfile("x86_64");
  const arm = workspaceProfile("arm64");
  expect(decideCall(x86, "arch_prctl", []).action).toBe("SCMP_ACT_ALLOW");
  expect(decideCall(arm, "arch_prctl", []).action).toBe("SCMP_ACT_ERRNO");
  for (const profile of [x86, arm]) {
    for (const rule of profile.syscalls) {
      expect("processors" in rule).toBe(false);
    }
  }
  const engineResult = profileFor("engine", "x86_64");
  expect(engineResult.kind).toBe("success");
});

test("NST-30: the default action is an error", () => {
  for (const architecture of ["x86_64", "arm64"] as const) {
    expect(engineProfile(architecture).defaultAction).toBe("SCMP_ACT_ERRNO");
  }
});

test("NST-31: the profile adds exactly 14 calls", () => {
  for (const architecture of ["x86_64", "arm64"] as const) {
    const workspace = workspaceProfile(architecture);
    const engine = engineProfile(architecture);
    const workspaceNames = allNames(workspace);
    const engineNames = allNames(engine);
    for (const name of workspaceNames) {
      expect(engineNames.has(name)).toBe(true);
    }
    const workspaceCalls = unconditionalCalls(workspace);
    const engineCalls = unconditionalCalls(engine);
    for (const name of workspaceCalls) {
      expect(engineCalls.has(name)).toBe(true);
    }
    const added = new Set<string>();
    for (const name of engineCalls) {
      if (!workspaceCalls.has(name)) {
        added.add(name);
      }
    }
    expect(added).toEqual(new Set(ENGINE_CALLS));
    expect(added.size).toBe(14);
  }
});

test("NST-32: bpf and keyctl are refused", () => {
  for (const architecture of ["x86_64", "arm64"] as const) {
    const profile = engineProfile(architecture);
    for (const name of ["bpf", "keyctl", "fsopen", "init_module", "perf_event_open"]) {
      expect(decideCall(profile, name, []).action).toBe("SCMP_ACT_ERRNO");
    }
  }
});
