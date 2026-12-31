import { expect, test } from "bun:test";
import { goodReport } from "../../testing/engine-reports";
import {
  type AuditCheck,
  auditReport,
  type EngineReport,
  parseReport,
  SOCKET_NAMES,
} from "./audit-report";
import type { ContainerRole } from "./container-spec";

const ROLES: readonly ContainerRole[] = ["workspace", "egress", "engine", "helper"];
const ENGINES = ["podman", "docker"] as const;

function reportOf(raw: unknown): EngineReport {
  const parsed = parseReport(raw);
  if (parsed.kind !== "success") {
    throw new Error(parsed.message);
  }
  return parsed.value;
}

function checkOf(role: ContainerRole, raw: unknown, id: string): AuditCheck {
  const check = auditReport(role, reportOf(raw)).find((entry) => entry.id === id);
  if (check === undefined) {
    throw new Error(`the audit has no check ${id}`);
  }
  return check;
}

const MAIN_CONTAINER = {
  id: "0123456789abcdef0123456789abcdef",
  name: "manamurl-workspace-test",
};

function engineChecksOf(raw: unknown): AuditCheck[] {
  return auditReport("engine", reportOf(raw), MAIN_CONTAINER);
}

function engineCheckOf(raw: unknown, id: string): AuditCheck {
  const check = engineChecksOf(raw).find((entry) => entry.id === id);
  if (check === undefined) {
    throw new Error(`the audit has no check ${id}`);
  }
  return check;
}

test("ISO-25: only the value false for Privileged passes", () => {
  for (const role of ROLES) {
    for (const engine of ENGINES) {
      const check = checkOf(role, goodReport(role, engine), "privileged");
      expect(check.state).toBe("ok");
    }
  }

  const trueReport = { ...goodReport("workspace", "podman"), HostConfig: { Privileged: true } };
  expect(checkOf("workspace", trueReport, "privileged").state).toBe("fail");

  const textReport = { ...goodReport("workspace", "podman"), HostConfig: { Privileged: "false" } };
  expect(checkOf("workspace", textReport, "privileged").state).toBe("fail");

  const absentReport = { ...goodReport("workspace", "podman"), HostConfig: {} };
  const absentCheck = checkOf("workspace", absentReport, "privileged");
  expect(absentCheck.state).toBe("fail");
  expect(absentCheck.found).toBe("absent");
});

test("ISO-26: only the user 59000:59000 passes", () => {
  const good = checkOf("workspace", goodReport("workspace", "podman"), "user");
  expect(good.state).toBe("ok");

  for (const user of ["0:0", "", "59000", undefined]) {
    const raw = {
      ...goodReport("workspace", "podman"),
      Config: user === undefined ? {} : { User: user },
    };
    const check = checkOf("workspace", raw, "user");
    expect(check.state).toBe("fail");
    if (user === undefined) {
      expect(check.found).toBe("absent");
    }
  }

  const withoutHostConfig = {
    Name: "manamurl-workspace-test",
    Config: { User: "59000:59000" },
  };
  const parsed = parseReport(withoutHostConfig);
  expect(parsed.kind).toBe("failure");
  if (parsed.kind === "failure") {
    expect(parsed.reason).toBe("bad_report");
  }
});

test("ISO-27: an added capability is refused for each role", () => {
  const roles: readonly ContainerRole[] = ["workspace", "egress", "engine", "helper", "room"];
  for (const role of roles) {
    for (const name of ["SYS_ADMIN", "CAP_SYS_ADMIN"]) {
      const addedBase = goodReport(role, "podman");
      const added = {
        ...addedBase,
        HostConfig: {
          ...(addedBase.HostConfig as Record<string, unknown>),
          CapAdd: [name],
        },
      };
      expect(checkOf(role, added, "capabilities").state).toBe("fail");

      const bounding = {
        ...addedBase,
        BoundingCaps: [name],
      };
      expect(checkOf(role, bounding, "capabilities").state).toBe("fail");
    }
  }

  const engineSetuid = {
    ...goodReport("engine", "podman"),
    HostConfig: {
      ...(goodReport("engine", "podman").HostConfig as Record<string, unknown>),
      CapAdd: ["CAP_SETUID"],
    },
  };
  expect(checkOf("engine", engineSetuid, "capabilities").state).toBe("ok");

  const workspaceSetuid = {
    ...goodReport("workspace", "podman"),
    HostConfig: {
      ...(goodReport("workspace", "podman").HostConfig as Record<string, unknown>),
      CapAdd: ["CAP_SETUID"],
    },
  };
  expect(checkOf("workspace", workspaceSetuid, "capabilities").state).toBe("fail");
});

test("ISO-29: no-new-privileges is necessary for the main container and the gate", () => {
  for (const role of ["workspace", "egress"] as const) {
    for (const engine of ENGINES) {
      const good = checkOf(role, goodReport(role, engine), "no-new-privileges");
      expect(good.state).toBe("ok");
    }
    for (const securityOpt of [
      ["seccomp=/dev/stdin"],
      ["no-new-privileges:false"],
      [],
      null,
      undefined,
    ]) {
      const base = goodReport(role, "podman");
      const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
      if (securityOpt === undefined) {
        delete hostConfig.SecurityOpt;
      } else {
        hostConfig.SecurityOpt = securityOpt;
      }
      const check = checkOf(role, { ...base, HostConfig: hostConfig }, "no-new-privileges");
      expect(check.state).toBe("fail");
    }
  }

  const engineChecks = auditReport("engine", reportOf(goodReport("engine", "podman")));
  expect(engineChecks.some((check) => check.id === "no-new-privileges")).toBe(false);
});

test("ISO-33: only the value true for ReadonlyRootfs passes", () => {
  const good = checkOf("workspace", goodReport("workspace", "podman"), "read-only-root");
  expect(good.state).toBe("ok");

  for (const value of [false, null, undefined]) {
    const base = goodReport("workspace", "podman");
    const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
    if (value === undefined) {
      delete hostConfig.ReadonlyRootfs;
    } else {
      hostConfig.ReadonlyRootfs = value;
    }
    const check = checkOf("workspace", { ...base, HostConfig: hostConfig }, "read-only-root");
    expect(check.state).toBe("fail");
  }
});

test("ISO-34: a device is refused for the main container and the gate", () => {
  for (const role of ["workspace", "egress"] as const) {
    const base = goodReport(role, "podman");
    const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
    const check = checkOf(
      role,
      { ...base, HostConfig: { ...hostConfig, Devices: [{ PathOnHost: "/dev/fuse" }] } },
      "devices",
    );
    expect(check.state).toBe("fail");
  }

  for (const device of ["/dev/net/tun", "/dev/fuse"]) {
    const base = goodReport("engine", "podman");
    const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
    const check = checkOf(
      "engine",
      { ...base, HostConfig: { ...hostConfig, Devices: [{ PathOnHost: device }] } },
      "devices",
    );
    expect(check.state).toBe("ok");
  }

  const base = goodReport("engine", "podman");
  const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
  const bad = checkOf(
    "engine",
    { ...base, HostConfig: { ...hostConfig, Devices: [{ PathOnHost: "/dev/kvm" }] } },
    "devices",
  );
  expect(bad.state).toBe("fail");
});

test("ISO-28: without BoundingCaps the report must have ALL in CapDrop", () => {
  const docker = goodReport("workspace", "docker");
  const hostConfig = docker.HostConfig as Record<string, unknown>;

  expect(
    checkOf(
      "workspace",
      { ...docker, HostConfig: { ...hostConfig, CapDrop: ["ALL"] } },
      "capabilities",
    ).state,
  ).toBe("ok");

  for (const capDrop of [["CHOWN"], null, undefined]) {
    const nextHostConfig: Record<string, unknown> = { ...hostConfig };
    if (capDrop === undefined) {
      delete nextHostConfig.CapDrop;
    } else {
      nextHostConfig.CapDrop = capDrop;
    }
    expect(
      checkOf("workspace", { ...docker, HostConfig: nextHostConfig }, "capabilities").state,
    ).toBe("fail");
  }

  const podman = goodReport("workspace", "podman");
  const podmanHostConfig = podman.HostConfig as Record<string, unknown>;
  expect(
    checkOf(
      "workspace",
      {
        ...podman,
        BoundingCaps: null,
        HostConfig: { ...podmanHostConfig, CapDrop: ["CAP_CHOWN"] },
      },
      "capabilities",
    ).state,
  ).toBe("ok");
});

test("ISO-30: each mount type other than volume and tmpfs is refused", () => {
  for (const type of ["bind", "image", "npipe", ""]) {
    const raw = {
      ...goodReport("workspace", "podman"),
      Mounts: [{ Type: type, Source: "/tmp", Destination: "/host" }],
    };
    expect(checkOf("workspace", raw, "mount-types").state).toBe("fail");
  }

  const absentType = {
    ...goodReport("workspace", "podman"),
    Mounts: [{ Source: "/tmp", Destination: "/host" }],
  };
  expect(checkOf("workspace", absentType, "mount-types").state).toBe("fail");

  const absentMounts = { ...goodReport("workspace", "podman") };
  delete absentMounts.Mounts;
  expect(checkOf("workspace", absentMounts, "mount-types").state).toBe("fail");

  for (const type of ["volume", "tmpfs"]) {
    const raw = {
      ...goodReport("workspace", "podman"),
      Mounts: [{ Type: type, Source: "/tmp", Destination: "/host" }],
    };
    expect(checkOf("workspace", raw, "mount-types").state).toBe("ok");
  }

  const bind = {
    ...goodReport("workspace", "podman"),
    Mounts: [{ Type: "bind", Source: "/tmp", Destination: "/host" }],
  };
  const bindCheck = checkOf("workspace", bind, "mount-types");
  expect(bindCheck.state).toBe("fail");
  expect(bindCheck.found).toBe("bind /tmp /host");
});

test("ISO-32: the mode host is refused in each namespace field", () => {
  const fields = [
    { field: "PidMode", id: "namespace-pid" },
    { field: "IpcMode", id: "namespace-ipc" },
    { field: "UsernsMode", id: "namespace-user" },
    { field: "UTSMode", id: "namespace-uts" },
    { field: "NetworkMode", id: "namespace-network" },
  ] as const;

  for (const { field, id } of fields) {
    for (const value of ["host", "HOST", "host:x"]) {
      const base = goodReport("workspace", "podman");
      const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
      hostConfig[field] = value;
      const checks = auditReport("workspace", reportOf({ ...base, HostConfig: hostConfig }));
      expect(checks.filter((check) => check.state === "fail").map((check) => check.id)).toEqual([
        id,
      ]);
    }

    const absentBase = goodReport("workspace", "podman");
    const absentHostConfig = { ...(absentBase.HostConfig as Record<string, unknown>) };
    delete absentHostConfig[field];
    const absentChecks = auditReport(
      "workspace",
      reportOf({ ...absentBase, HostConfig: absentHostConfig }),
    );
    expect(absentChecks.filter((check) => check.state === "fail").map((check) => check.id)).toEqual(
      [id],
    );
    const absentCheck = absentChecks.find((check) => check.id === id);
    expect(absentCheck?.found).toBe("absent");

    for (const value of ["private", "shareable", "bridge", ""]) {
      const base = goodReport("workspace", "podman");
      const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
      hostConfig[field] = value;
      expect(checkOf("workspace", { ...base, HostConfig: hostConfig }, id).state).toBe("ok");
    }
  }
});

test("ISO-31: each socket name in a source or destination is refused", () => {
  const names = ["docker", "podman", "containerd", "crio"].map((base) => `${base}.sock`);
  expect(SOCKET_NAMES).toEqual(names);
  for (const name of names) {
    const path = `/run/${name}`;
    const inSource = {
      ...goodReport("workspace", "podman"),
      Mounts: [{ Type: "volume", Source: path, Destination: "/data" }],
    };
    expect(checkOf("workspace", inSource, "sockets").state).toBe("fail");
    expect(checkOf("workspace", inSource, "mount-types").state).toBe("ok");

    const inDestination = {
      ...goodReport("workspace", "podman"),
      Mounts: [{ Type: "volume", Source: "/data", Destination: path }],
    };
    expect(checkOf("workspace", inDestination, "sockets").state).toBe("fail");
    expect(checkOf("workspace", inDestination, "mount-types").state).toBe("ok");
  }
});

test("NST-22: an added capability is refused", () => {
  const good = engineChecksOf(goodReport("engine", "podman"));
  expect(good.map((check) => check.state)).toEqual(good.map(() => "ok"));

  const addedBase = goodReport("engine", "podman");
  const added = {
    ...addedBase,
    HostConfig: {
      ...(addedBase.HostConfig as Record<string, unknown>),
      CapAdd: ["SYS_ADMIN"],
    },
  };
  const addedCheck = engineCheckOf(added, "capabilities");
  expect(addedCheck.state).toBe("fail");
  expect(addedCheck.found).toContain("SYS_ADMIN");

  const bounding = { ...addedBase, BoundingCaps: ["SYS_ADMIN"] };
  const boundingCheck = engineCheckOf(bounding, "capabilities");
  expect(boundingCheck.state).toBe("fail");
  expect(boundingCheck.found).toContain("SYS_ADMIN");
});

test("NST-24: a third device is refused", () => {
  const base = goodReport("engine", "podman");
  const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
  const raw = {
    ...base,
    HostConfig: {
      ...hostConfig,
      Devices: [
        { PathOnHost: "/dev/net/tun" },
        { PathOnHost: "/dev/fuse" },
        { PathOnHost: "/dev/kvm" },
      ],
    },
  };
  const check = engineCheckOf(raw, "devices");
  expect(check.state).toBe("fail");
  expect(check.found).toContain("/dev/kvm");
});

test("NST-22: the main container still permits no capability", () => {
  const base = goodReport("workspace", "podman");
  const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
  const raw = {
    ...base,
    HostConfig: { ...hostConfig, CapAdd: ["SETUID"] },
  };
  expect(checkOf("workspace", raw, "capabilities").state).toBe("fail");
});

test("NST-24: the network of a different container is refused", () => {
  const base = goodReport("engine", "podman");
  const hostConfig = { ...(base.HostConfig as Record<string, unknown>) };
  const raw = {
    ...base,
    HostConfig: { ...hostConfig, NetworkMode: "container:manamurl-other1" },
  };
  expect(engineCheckOf(raw, "engine-network").state).toBe("fail");
});
