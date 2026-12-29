import type { ContainerRole } from "../controller/containers/container-spec";

export function goodReport(
  role: ContainerRole,
  engine: "podman" | "docker",
): Record<string, unknown> {
  const name = `manamurl-${role}-test`;
  return {
    Name: engine === "docker" ? `/${name}` : name,
    Config: {
      User: "59000:59000",
    },
    HostConfig: {
      Privileged: false,
    },
  };
}
