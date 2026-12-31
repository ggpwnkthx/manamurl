import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { HostEngineFacts } from "./host-engine";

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

export const ENGINE_CAPABILITIES: readonly ["SETUID", "SETGID"] = ["SETUID", "SETGID"]; // NST-20

export const ENGINE_DEVICES: readonly ["/dev/net/tun", "/dev/fuse"] = ["/dev/net/tun", "/dev/fuse"]; // NST-23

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

export function renderCreateArgs(
  spec: ContainerSpec,
  facts: HostEngineFacts,
): Outcome<string[], SpecReason | "fact_not_known"> {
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
  const engineSecurityArgs: string[] = [];
  if (spec.role === "engine") {
    switch (facts.engine) {
      case "podman":
        engineSecurityArgs.push("--security-opt", "unmask=ALL");
        break;
      case "docker":
        engineSecurityArgs.push("--security-opt", "systempaths=unconfined");
        break;
      default:
        return assertNever(facts.engine);
    }
    engineSecurityArgs.push("--security-opt", "label=disable");
    switch (facts.appArmor) {
      case "yes":
        engineSecurityArgs.push("--security-opt", "apparmor=unconfined");
        break;
      case "no":
        break;
      case "not_known":
        return failure("fact_not_known", "It is not known if the host uses AppArmor.");
      default:
        return assertNever(facts.appArmor);
    }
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
    // NST-21: the two map programs need their file capabilities, so the engine container has no no-new-privileges.
    ...(spec.role === "engine" ? [] : ["--security-opt", "no-new-privileges"]),
    "--security-opt",
    "seccomp=/dev/stdin",
    ...(spec.role === "engine"
      ? ENGINE_CAPABILITIES.flatMap((capability) => ["--cap-add", capability])
      : []),
    ...(spec.role === "engine" ? ENGINE_DEVICES.flatMap((device) => ["--device", device]) : []),
    ...engineSecurityArgs,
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
