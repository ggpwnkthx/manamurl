import { expect, test } from "bun:test";
import { ABSENT, success, unknown } from "../../shared/outcome";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { engineContainerSpec } from "../nested-engine/engine-container";
import {
  type ContainerRole,
  type ContainerSpec,
  type ResourceLimits,
  renderCreateArgs,
} from "./container-spec";
import type { HostEngineFacts } from "./host-engine";
import { mainContainerSpec } from "./main-container";
import { ensureVolume } from "./volumes";

const PODMAN_FACTS: HostEngineFacts = {
  engine: "podman",
  version: "4.0.0",
  architecture: "x86_64",
  seccomp: "yes",
  appArmor: "no",
};

const DOCKER_FACTS: HostEngineFacts = {
  engine: "docker",
  version: "24.0.0",
  architecture: "x86_64",
  seccomp: "yes",
  appArmor: "no",
};

function engineSpec(): ContainerSpec {
  return engineContainerSpec({
    workspaceId: "aaaaaa",
    projectId: "bbbbbb",
    image: "localhost/manamurl-test:engine",
    processLimit: 512,
    gateAddress: undefined,
  });
}

function optionValues(args: readonly string[], option: string): string[] {
  return args
    .map((arg, index) => (arg === option ? args[index + 1] : undefined))
    .filter((value): value is string => value !== undefined);
}

function engineArgs(facts: HostEngineFacts): string[] {
  const result = renderCreateArgs(engineSpec(), facts);
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

test("ISO-1 ISO-2 ISO-3 ISO-4 ISO-8: the arguments of a container have only the permitted settings", () => {
  const roles: ContainerRole[] = ["workspace", "egress", "helper"];
  for (const role of roles) {
    const result = renderCreateArgs(
      {
        name: `test-${role}`,
        role,
        image: "localhost/manamurl-test:workspace",
        command: ["tini", "--", "sleep", "1"],
        network: { kind: "none" },
        volumes: [],
        tmpfs: [],
        limits: { processes: 1 },
        labels: {},
        env: {},
      },
      PODMAN_FACTS,
    );
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const args = result.value;
    const hasPair = (option: string, value: string): boolean =>
      args.some((arg, index) => arg === option && args[index + 1] === value);
    expect(hasPair("--user", "59000:59000")).toBe(true);
    expect(hasPair("--cap-drop", "ALL")).toBe(true);
    expect(args).toContain("--read-only");
    for (const forbidden of ["--privileged", "--cap-add", "--device"]) {
      expect(args).not.toContain(forbidden);
    }
  }
});

test("ISO-5: the main container and the gate get no-new-privileges", () => {
  const roles: ContainerRole[] = ["workspace", "egress", "helper"];
  for (const role of roles) {
    const result = renderCreateArgs(
      {
        name: `test-${role}`,
        role,
        image: "localhost/manamurl-test:workspace",
        command: ["tini", "--", "sleep", "1"],
        network: { kind: "none" },
        volumes: [],
        tmpfs: [],
        limits: { processes: 1 },
        labels: {},
        env: {},
      },
      PODMAN_FACTS,
    );
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const args = result.value;
    const values = args
      .map((arg, index) => (arg === "--security-opt" ? args[index + 1] : undefined))
      .filter((value): value is string => value !== undefined);
    expect(values.filter((value) => value === "no-new-privileges")).toHaveLength(1);
  }
});

test("ISO-10: a volume name with a slash is refused before the engine", async () => {
  for (const name of ["a/b", "/etc"]) {
    const result = renderCreateArgs(
      {
        name: "test-workspace",
        role: "workspace",
        image: "localhost/manamurl-test:workspace",
        command: ["tini", "--", "sleep", "1"],
        network: { kind: "none" },
        volumes: [{ name, at: "/x", readOnly: false }],
        tmpfs: [],
        limits: { processes: 1 },
        labels: {},
        env: {},
      },
      PODMAN_FACTS,
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_volume");
    }
  }
  const engine = makeRecordingEngine(() => success({ stdout: "", stderr: "" }));
  const result = await ensureVolume(engine, "a/b", {});
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("bad_volume");
  }
  expect(engine.calls).toHaveLength(0);
});

test("ISO-11: a mount path with a colon is refused before the engine", () => {
  for (const at of ["/a:b", "/a/../b"]) {
    const result = renderCreateArgs(
      {
        name: "test-workspace",
        role: "workspace",
        image: "localhost/manamurl-test:workspace",
        command: ["tini", "--", "sleep", "1"],
        network: { kind: "none" },
        volumes: [{ name: "v", at, readOnly: false }],
        tmpfs: [],
        limits: { processes: 1 },
        labels: {},
        env: {},
      },
      PODMAN_FACTS,
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_path");
    }
  }
});

test("ISO-10: a volume read without an answer makes no volume", async () => {
  const engine = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return unknown("timeout", "no answer");
    }
    return success({ stdout: "", stderr: "" });
  });
  const result = await ensureVolume(engine, "v", {});
  expect(result.kind).toBe("unknown");
  expect(engine.calls).toHaveLength(1);
  expect(engine.calls[0]?.method).toBe("inspect");

  const absentEngine = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(ABSENT);
    }
    return success({ stdout: "", stderr: "" });
  });
  const absent = await ensureVolume(absentEngine, "v", {});
  expect(absent.kind).toBe("success");
  expect(absentEngine.calls).toHaveLength(2);
  expect(absentEngine.calls[0]?.method).toBe("inspect");
  expect(absentEngine.calls[1]?.method).toBe("change");
  expect(absentEngine.calls[1]?.args).toEqual(["volume", "create", "v"]);
});

function workspaceSpec(limits: ResourceLimits): ContainerSpec {
  return {
    name: "test-workspace",
    role: "workspace",
    image: "localhost/manamurl-test:workspace",
    command: ["tini", "--", "sleep", "1"],
    network: { kind: "none" },
    volumes: [],
    tmpfs: [],
    limits,
    labels: {},
    env: {},
  };
}

function tmpfsValues(args: readonly string[]): string[] {
  return args
    .map((arg, index) => (arg === "--tmpfs" ? args[index + 1] : undefined))
    .filter((value): value is string => value !== undefined);
}

function limitsWith(
  field: "processes" | "memoryMiB" | "processors",
  value: number,
): ResourceLimits {
  if (field === "processes") {
    return { processes: value };
  }
  if (field === "memoryMiB") {
    return { processes: 512, memoryMiB: value };
  }
  return { processes: 512, processors: value };
}

test("ISO-14 ISO-15 ISO-16 ISO-17: each tmpfs has its options", () => {
  const result = renderCreateArgs(
    mainContainerSpec({
      workspaceId: "aaaaaa",
      projectId: "bbbbbb",
      image: "localhost/manamurl-test:workspace",
      limits: { processes: 1 },
      configLabel: {},
      network: { kind: "none" },
      env: {},
    }),
    PODMAN_FACTS,
  );
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  expect(tmpfsValues(result.value)).toEqual([
    "/tmp:rw,exec,nosuid,nodev,mode=1777",
    "/var/tmp:rw,exec,nosuid,nodev,mode=1777",
    "/run:rw,exec,nosuid,nodev,mode=1777,size=64m",
  ]);
});

test("ISO-18 ISO-19 ISO-20: only positive limits go to the engine", () => {
  const full = renderCreateArgs(
    workspaceSpec({ processes: 512, memoryMiB: 1024, processors: 1.5 }),
    PODMAN_FACTS,
  );
  expect(full.kind).toBe("success");
  if (full.kind !== "success") {
    throw new Error(full.message);
  }
  const pids = full.value.indexOf("--pids-limit");
  expect(full.value.slice(pids, pids + 6)).toEqual([
    "--pids-limit",
    "512",
    "--memory",
    "1024m",
    "--cpus",
    "1.5",
  ]);

  for (const limits of [{ processes: 512 }, { processes: 512, memoryMiB: 0, processors: 0 }]) {
    const result = renderCreateArgs(workspaceSpec(limits), PODMAN_FACTS);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const pidsAt = result.value.findIndex(
      (arg, index) => arg === "--pids-limit" && result.value[index + 1] === "512",
    );
    expect(pidsAt).not.toBe(-1);
    expect(result.value).not.toContain("--memory");
    expect(result.value).not.toContain("--cpus");
  }

  for (const value of [-1, Number.NaN]) {
    for (const field of ["processes", "memoryMiB", "processors"] as const) {
      const result = renderCreateArgs(workspaceSpec(limitsWith(field, value)), PODMAN_FACTS);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("bad_limit");
        expect(result.message).toBe(`${field} is not a permitted limit`);
      }
    }
  }
  for (const value of [0, 1.5]) {
    const result = renderCreateArgs(workspaceSpec(limitsWith("processes", value)), PODMAN_FACTS);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_limit");
    }
  }
});

test("EGR-6: a network address that is not valid makes no container", () => {
  for (const address of ["10.213.7", "10.213.7.300", "::1"]) {
    const result = renderCreateArgs(
      {
        name: "test-workspace",
        role: "workspace",
        image: "localhost/manamurl-test:workspace",
        command: ["tini", "--", "sleep", "1"],
        network: { kind: "network", name: "n", address },
        volumes: [],
        tmpfs: [],
        limits: { processes: 1 },
        labels: {},
        env: {},
      },
      PODMAN_FACTS,
    );
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_network");
      expect(result.message).toBe(`${address} is not an IPv4 address`);
    }
  }
  const result = renderCreateArgs(
    {
      name: "test-workspace",
      role: "workspace",
      image: "localhost/manamurl-test:workspace",
      command: ["tini", "--", "sleep", "1"],
      network: { kind: "network", name: "n", address: "10.213.7.19" },
      volumes: [],
      tmpfs: [],
      limits: { processes: 1 },
      labels: {},
      env: {},
    },
    PODMAN_FACTS,
  );
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    const networkAt = result.value.indexOf("--network");
    expect(result.value.slice(networkAt, networkAt + 4)).toEqual([
      "--network",
      "n",
      "--ip",
      "10.213.7.19",
    ]);
  }
});

test("EGR-51 EGR-52: a gate announces its address in its own network namespace", () => {
  const image = "localhost/manamurl-test:workspace";
  const gate = renderCreateArgs(
    {
      name: "test-egress",
      role: "egress",
      image,
      command: ["tini", "--", "sleep", "1"],
      network: { kind: "network", name: "n", address: "10.213.7.18" },
      volumes: [],
      tmpfs: [],
      limits: { processes: 1 },
      labels: {},
      env: {},
    },
    PODMAN_FACTS,
  );
  expect(gate.kind).toBe("success");
  if (gate.kind !== "success") {
    throw new Error(gate.message);
  }
  const sysctlAt = gate.value.indexOf("--sysctl");
  expect(sysctlAt).toBeGreaterThanOrEqual(0);
  expect(gate.value.slice(sysctlAt, sysctlAt + 2)).toEqual([
    "--sysctl",
    "net.ipv4.conf.all.arp_notify=1",
  ]);
  expect(gate.value.filter((arg) => arg === "--sysctl")).toHaveLength(1);
  expect(sysctlAt).toBeLessThan(gate.value.indexOf(image));

  for (const role of ["workspace", "helper", "room"] as const) {
    const result = renderCreateArgs(
      {
        name: `test-${role}`,
        role,
        image,
        command: ["tini", "--", "sleep", "1"],
        network: { kind: "network", name: "n", address: "10.213.7.19" },
        volumes: [],
        tmpfs: [],
        limits: { processes: 1 },
        labels: {},
        env: {},
      },
      PODMAN_FACTS,
    );
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    expect(result.value).not.toContain("--sysctl");
  }
});

test("NST-2: only the engine container can join a container", () => {
  const result = renderCreateArgs(
    {
      name: "test-workspace",
      role: "workspace",
      image: "localhost/manamurl-test:workspace",
      command: ["tini", "--", "sleep", "1"],
      network: { kind: "container", name: "manamurl-aaaaaa" },
      volumes: [],
      tmpfs: [],
      limits: { processes: 1 },
      labels: {},
      env: {},
    },
    PODMAN_FACTS,
  );
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("bad_name");
    expect(result.message).toBe("the network container belongs only to the engine container");
  }
});

test("NST-20 NST-21: the two capabilities and no other", () => {
  const args = engineArgs(PODMAN_FACTS);
  expect(optionValues(args, "--cap-drop")).toEqual(["ALL"]);
  expect(optionValues(args, "--cap-add")).toEqual(["SETUID", "SETGID"]);
  expect(args.some((arg) => arg.includes("no-new-privileges"))).toBe(false);
});

test("NST-23: the two devices and no other", () => {
  const args = engineArgs(PODMAN_FACTS);
  expect(optionValues(args, "--device")).toEqual(["/dev/net/tun", "/dev/fuse"]);
});

test("NST-25 NST-26: each engine gets its path option", () => {
  const podman = optionValues(engineArgs(PODMAN_FACTS), "--security-opt");
  expect(podman).toContain("unmask=ALL");
  expect(podman.some((value) => value.includes("systempaths"))).toBe(false);

  const docker = optionValues(engineArgs(DOCKER_FACTS), "--security-opt");
  expect(docker).toContain("systempaths=unconfined");
  expect(docker.some((value) => value.includes("unmask"))).toBe(false);
});

test("NST-27 NST-28: the access control options", () => {
  const withAppArmor = optionValues(
    engineArgs({ ...PODMAN_FACTS, appArmor: "yes" }),
    "--security-opt",
  );
  expect(withAppArmor).toContain("apparmor=unconfined");
  expect(withAppArmor).toContain("label=disable");

  const withoutAppArmor = optionValues(
    engineArgs({ ...PODMAN_FACTS, appArmor: "no" }),
    "--security-opt",
  );
  expect(withoutAppArmor).not.toContain("apparmor=unconfined");
  expect(withoutAppArmor).toContain("label=disable");

  const notKnown = renderCreateArgs(engineSpec(), { ...PODMAN_FACTS, appArmor: "not_known" });
  expect(notKnown.kind).toBe("failure");
  if (notKnown.kind === "failure") {
    expect(notKnown.reason).toBe("fact_not_known");
  }
});

test("NST-20: the other roles did not change", () => {
  const roles: ContainerRole[] = ["workspace", "egress", "helper"];
  for (const role of roles) {
    const result = renderCreateArgs(
      {
        name: `test-${role}`,
        role,
        image: "localhost/manamurl-test:workspace",
        command: ["tini", "--", "sleep", "1"],
        network: { kind: "none" },
        volumes: [],
        tmpfs: [],
        limits: { processes: 1 },
        labels: {},
        env: {},
      },
      { ...DOCKER_FACTS, appArmor: "yes" },
    );
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const args = result.value;
    expect(args).not.toContain("--cap-add");
    expect(args).not.toContain("--device");
    expect(args.some((arg) => arg.includes("unconfined"))).toBe(false);
  }
});
