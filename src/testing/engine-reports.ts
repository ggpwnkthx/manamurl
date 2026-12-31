import type { ContainerRole } from "../controller/containers/container-spec";

export function goodReport(
  role: ContainerRole,
  engine: "podman" | "docker",
): Record<string, unknown> {
  const name = `manamurl-${role}-test`;
  const hostConfig: Record<string, unknown> = {
    Privileged: false,
    ReadonlyRootfs: true,
    SecurityOpt:
      role === "engine" ? ["seccomp=/dev/stdin"] : ["no-new-privileges", "seccomp=/dev/stdin"],
    Devices: role === "engine" ? [{ PathOnHost: "/dev/net/tun" }, { PathOnHost: "/dev/fuse" }] : [],
    PidMode: "",
    IpcMode: "shareable",
    UsernsMode: "",
    UTSMode: "",
    NetworkMode: role === "engine" ? "container:manamurl-workspace-test" : "",
  };
  if (engine === "docker") {
    hostConfig.CapDrop = ["ALL"];
  }
  return {
    Name: engine === "docker" ? `/${name}` : name,
    ...(engine === "podman" ? { BoundingCaps: null } : {}),
    Config: {
      User: "59000:59000",
    },
    Mounts: [
      { Type: "volume", Source: `manamurl-${role}-code`, Destination: "/workspace" },
      { Type: "volume", Source: `manamurl-${role}-home`, Destination: "/home/agent" },
      { Type: "tmpfs", Source: "tmpfs", Destination: "/tmp" },
      { Type: "tmpfs", Source: "tmpfs", Destination: "/var/tmp" },
      { Type: "tmpfs", Source: "tmpfs", Destination: "/run" },
    ],
    HostConfig: hostConfig,
  };
}
