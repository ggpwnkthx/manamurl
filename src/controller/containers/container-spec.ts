import { failure, type Outcome, success } from "../../shared/outcome";

export type ContainerRole = "workspace" | "egress" | "engine" | "helper" | "room";

export type ContainerSpec = {
  name: string;
  role: ContainerRole;
  image: string;
  command: string[];
  network: { kind: "none" };
};

export type SpecReason =
  | "bad_name"
  | "role_not_ready"
  | "bad_volume"
  | "bad_path"
  | "bad_limit"
  | "bad_label"
  | "bad_network";

const CONTAINER_USER = "59000:59000"; // ISO-1

const CONTAINER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;

export function renderCreateArgs(spec: ContainerSpec): Outcome<string[], SpecReason> {
  if (!CONTAINER_NAME.test(spec.name)) {
    return failure("bad_name", `${spec.name} is not a container name`);
  }
  if (spec.role === "engine") {
    return failure("role_not_ready", "the engine container comes with M2-S10");
  }
  return success([
    "create",
    "--name",
    spec.name,
    "--user",
    CONTAINER_USER,
    "--cap-drop",
    "ALL",
    "--read-only",
    "--security-opt",
    "no-new-privileges",
    "--security-opt",
    "seccomp=/dev/stdin",
    "--network",
    "none",
    spec.image,
    ...spec.command,
  ]);
}
