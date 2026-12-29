import type { ContainerRole } from "../controller/containers/container-spec";

export function goodReport(
  role: ContainerRole,
  engine: "podman" | "docker",
): Record<string, unknown> {
  const name = `manamurl-${role}-test`;
  const hostConfig: Record<string, unknown> = {
    Privileged: false,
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
    HostConfig: hostConfig,
  };
}
