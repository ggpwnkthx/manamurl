import { failure, type Outcome, success } from "../../shared/outcome";

export type ContainerRole = "workspace" | "egress" | "engine" | "helper" | "room";

export type VolumeMount = { name: string; at: string; readOnly: boolean };

export type TmpfsMount = { at: string; sizeMiB?: number };

export type ResourceLimits = {
  processes: number;
  memoryMiB?: number;
  processors?: number;
};

export type ContainerNetwork =
  | { kind: "none" }
  | { kind: "network"; name: string; address: string }
  | { kind: "container"; name: string };

export type ContainerSpec = {
  name: string;
  role: ContainerRole;
  image: string;
  command: string[];
  network: ContainerNetwork;
  volumes: VolumeMount[];
  tmpfs: TmpfsMount[];
  limits: ResourceLimits;
  labels: Record<string, string>;
  env: Record<string, string>;
  interactive?: true;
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

// A newer network backend sets arp_notify on a container interface, so a replacement gate announces its address at once.
// An older backend such as netavark 1.4.0 does not, so each gate sets arp_notify in its own network namespace instead of depending on the backend.
const GATE_ARP_NOTIFY = "net.ipv4.conf.all.arp_notify=1";

const CONTAINER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;

const VOLUME_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/;

const MOUNT_PATH = /^\/[A-Za-z0-9_./-]+$/;

function isIpv4Address(text: string): boolean {
  const parts = text.split(".");
  if (parts.length !== 4) {
    return false;
  }
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return false;
    }
    if (Number(part) > 255) {
      return false;
    }
  }
  return true;
}

export function renderCreateArgs(spec: ContainerSpec): Outcome<string[], SpecReason> {
  if (!CONTAINER_NAME.test(spec.name)) {
    return failure("bad_name", `${spec.name} is not a container name`);
  }
  if (spec.network.kind === "container") {
    if (spec.role !== "engine") {
      return failure("bad_name", "the network container belongs only to the engine container");
    }
    if (!CONTAINER_NAME.test(spec.network.name)) {
      return failure("bad_network", `${spec.network.name} is not a container name`);
    }
  }
  if (spec.network.kind === "network") {
    if (!CONTAINER_NAME.test(spec.network.name)) {
      return failure("bad_network", `${spec.network.name} is not a container name`);
    }
    if (!isIpv4Address(spec.network.address)) {
      return failure("bad_network", `${spec.network.address} is not an IPv4 address`);
    }
  }
  for (const key of Object.keys(spec.labels)) {
    if (!key.startsWith("manamurl.")) {
      return failure("bad_label", `${key} is not a name of a Manamurl label`);
    }
  }
  if (spec.role === "engine") {
    return failure("role_not_ready", "the engine container comes with M2-S10");
  }
  for (const volume of spec.volumes) {
    if (!VOLUME_NAME.test(volume.name)) {
      return failure("bad_volume", `${volume.name} is not a volume name`);
    }
    if (!MOUNT_PATH.test(volume.at) || volume.at.split("/").includes("..")) {
      return failure("bad_path", `${volume.at} is not a mount path`);
    }
  }
  for (const mount of spec.tmpfs) {
    if (!MOUNT_PATH.test(mount.at) || mount.at.split("/").includes("..")) {
      return failure("bad_path", `${mount.at} is not a mount path`);
    }
  }
  if (!Number.isInteger(spec.limits.processes) || spec.limits.processes < 1) {
    return failure("bad_limit", "processes is not a permitted limit");
  }
  const memoryMiB = spec.limits.memoryMiB;
  if (memoryMiB !== undefined && (!Number.isFinite(memoryMiB) || memoryMiB < 0)) {
    return failure("bad_limit", "memoryMiB is not a permitted limit");
  }
  const processors = spec.limits.processors;
  if (processors !== undefined && (!Number.isFinite(processors) || processors < 0)) {
    return failure("bad_limit", "processors is not a permitted limit");
  }
  const limitArgs = [
    "--pids-limit",
    `${spec.limits.processes}`,
    ...(memoryMiB !== undefined && memoryMiB > 0 ? ["--memory", `${memoryMiB}m`] : []),
    ...(processors !== undefined && processors > 0 ? ["--cpus", `${processors}`] : []),
  ];
  return success([
    "create",
    "--name",
    spec.name,
    ...Object.entries(spec.labels).flatMap(([key, value]) => ["--label", `${key}=${value}`]),
    ...Object.entries(spec.env).flatMap(([key, value]) => ["--env", `${key}=${value}`]),
    "--user",
    CONTAINER_USER,
    "--cap-drop",
    "ALL",
    "--read-only",
    "--security-opt",
    "no-new-privileges",
    "--security-opt",
    "seccomp=/dev/stdin",
    ...(spec.network.kind === "none"
      ? ["--network", "none"]
      : spec.network.kind === "container"
        ? ["--network", `container:${spec.network.name}`]
        : ["--network", spec.network.name, "--ip", spec.network.address]),
    ...(spec.role === "workspace" ? ["--restart=unless-stopped"] : []),
    ...(spec.interactive === true ? ["--interactive"] : []),
    ...spec.volumes.flatMap((volume) => [
      "--volume",
      `${volume.name}:${volume.at}${volume.readOnly ? ":ro" : ""}`,
    ]),
    ...spec.tmpfs.flatMap((mount) => [
      "--tmpfs",
      `${mount.at}:rw,exec,nosuid,nodev,mode=1777${mount.sizeMiB !== undefined ? `,size=${mount.sizeMiB}m` : ""}`,
    ]),
    ...limitArgs,
    ...(spec.role === "egress" ? ["--sysctl", GATE_ARP_NOTIFY] : []),
    spec.image,
    ...spec.command,
  ]);
}
