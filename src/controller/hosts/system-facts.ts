import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { type Known, known, notKnown } from "../../shared/known";
import { type Outcome, success } from "../../shared/outcome";
import { readHostProgram } from "../engine-results/engine";
import type { HostRoute } from "../transport/host-command";

export const SYSTEM_READ_LIMIT_MS = 25000; // HST-19

export type DeviceMode = "open" | "closed" | "absent";

export type SystemFacts = {
  processor: Known<"x86_64" | "arm64">;
  processors: Known<number>;
  memoryBytes: Known<number>;
  system: Known<string>;
  podmanAppArmorProfile: Known<boolean>;
  maxUserNamespaces: Known<number>;
  tunDevice: Known<DeviceMode>;
  fuseDevice: Known<DeviceMode>;
  kernelSeccomp: Known<boolean>;
  appArmorRestrictsUserNamespaces: Known<"yes" | "no" | "no_such_setting">;
  endsProcessesAtLogout: Known<boolean>;
};

export const SYSTEM_READ_SCRIPT = String.raw`read_file() {
  name=$1
  file=$2
  dir=$(dirname "$file" 2>/dev/null)
  if [ -z "$dir" ] || [ ! -r "$dir" ]; then
    printf '%s=\n' "$name"
    return
  fi
  if [ ! -e "$file" ]; then
    printf '%s=absent\n' "$name"
    return
  fi
  value=$(cat "$file" 2>/dev/null) || value=
  printf '%s=%s\n' "$name" "$value"
}
read_device() {
  name=$1
  file=$2
  dir=$(dirname "$file" 2>/dev/null)
  if [ -z "$dir" ] || [ ! -r "$dir" ]; then
    printf '%s=\n' "$name"
    return
  fi
  if [ ! -e "$file" ]; then
    printf '%s=absent\n' "$name"
    return
  fi
  mode=$(stat -L -c %a "$file" 2>/dev/null) || mode=
  printf '%s=%s\n' "$name" "$mode"
}
read_presence() {
  name=$1
  file=$2
  dir=$(dirname "$file" 2>/dev/null)
  if [ -z "$dir" ] || [ ! -r "$dir" ]; then
    printf '%s=\n' "$name"
    return
  fi
  if [ ! -e "$file" ]; then
    printf '%s=absent\n' "$name"
    return
  fi
  printf '%s=true\n' "$name"
}
read_seccomp() {
  file=/proc/sys/kernel/seccomp/actions_avail
  dir=/proc/sys/kernel/seccomp
  if [ ! -r "$dir" ]; then
    printf 'kernel_seccomp=\n'
    return
  fi
  if [ ! -e "$file" ]; then
    printf 'kernel_seccomp=absent\n'
    return
  fi
  content=$(cat "$file" 2>/dev/null) || {
    printf 'kernel_seccomp=\n'
    return
  }
  found=no
  for word in $content; do
    if [ "$word" = errno ]; then
      found=yes
      break
    fi
  done
  if [ "$found" = yes ]; then
    printf 'kernel_seccomp=true\n'
  else
    printf 'kernel_seccomp=false\n'
  fi
}
read_system() {
  file=/etc/os-release
  if [ ! -r /etc ]; then
    printf 'system=\n'
    return
  fi
  if [ ! -e "$file" ]; then
    printf 'system=absent\n'
    return
  fi
  if ! value=$(awk -F= '/^ID=/{v=$2} /^VERSION_ID=/{s=$2} END{if (v == "" && s == "") exit 1; gsub(/"/, "", v); gsub(/"/, "", s); printf "%s %s", v, s}' "$file" 2>/dev/null); then
    printf 'system=\n'
    return
  fi
  printf 'system=%s\n' "$value"
}
value=$(uname -m 2>/dev/null) || value=
printf 'processor=%s\n' "$value"
value=$(getconf _NPROCESSORS_ONLN 2>/dev/null) || value=
printf 'processors=%s\n' "$value"
value=$(awk '/^MemTotal:/ {printf "%.0f", $2 * 1024; exit}' /proc/meminfo 2>/dev/null) || value=
printf 'memory_bytes=%s\n' "$value"
read_system
read_presence podman_apparmor_profile /etc/apparmor.d/podman
read_file max_user_namespaces /proc/sys/user/max_user_namespaces
read_device tun_device /dev/net/tun
read_device fuse_device /dev/fuse
read_seccomp
read_file apparmor_restricts_user_namespaces /proc/sys/kernel/apparmor_restrict_unprivileged_userns
if [ ! -d /run/systemd/system ]; then
  printf 'ends_processes_at_logout=no\n'
else
  linger=$(loginctl show-user "$(id -un)" --property=Linger --value 2>/dev/null) || linger=
  case "$linger" in
    yes) printf 'ends_processes_at_logout=no\n' ;;
    no) printf 'ends_processes_at_logout=yes\n' ;;
    *) printf 'ends_processes_at_logout=\n' ;;
  esac
fi`;

type Values = Map<string, string>;

function parseLines(text: string): Values {
  const values: Values = new Map();
  for (const line of text.split(/\r?\n/)) {
    const equals = line.indexOf("=");
    if (equals < 0) {
      continue;
    }
    const name = line.slice(0, equals).trim();
    const value = line.slice(equals + 1).trim();
    if (name.length > 0 && !values.has(name)) {
      values.set(name, value);
    }
  }
  return values;
}

function missing(name: string): Known<never> {
  return notKnown(`the host did not give ${name}`);
}

function parseProcessor(
  value: string | undefined,
  name: string,
  at: number,
): Known<"x86_64" | "arm64"> {
  if (value === "x86_64") {
    return known("x86_64", at);
  }
  if (value === "arm64" || value === "aarch64") {
    return known("arm64", at);
  }
  return missing(name);
}

function parseInteger(
  value: string | undefined,
  name: string,
  at: number,
  allowZero: boolean,
): Known<number> {
  if (value === undefined || !/^\d+$/.test(value)) {
    return missing(name);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || (!allowZero && parsed === 0)) {
    return missing(name);
  }
  return known(parsed, at);
}

function parseDeviceMode(value: string | undefined, name: string, at: number): Known<DeviceMode> {
  if (value === "absent") {
    return known("absent", at);
  }
  if (value === undefined || !/^[0-7]{3,4}$/.test(value)) {
    return missing(name);
  }
  const digits = value.slice(-3);
  const allReadWrite = [...digits].every((digit) => (Number.parseInt(digit, 8) & 0o6) === 0o6);
  return known(allReadWrite ? "open" : "closed", at);
}

function parseBoolean(value: string | undefined, name: string, at: number): Known<boolean> {
  if (value === "true" || value === "yes" || value === "1") {
    return known(true, at);
  }
  if (value === "false" || value === "no" || value === "0") {
    return known(false, at);
  }
  return missing(name);
}

function parseProfile(value: string | undefined, name: string, at: number): Known<boolean> {
  if (value === "absent") {
    return known(false, at);
  }
  return parseBoolean(value, name, at);
}

function parseAppArmor(
  value: string | undefined,
  name: string,
  at: number,
): Known<"yes" | "no" | "no_such_setting"> {
  if (value === "absent") {
    return known("no_such_setting", at);
  }
  if (value === "1" || value === "yes") {
    return known("yes", at);
  }
  if (value === "0" || value === "no") {
    return known("no", at);
  }
  return missing(name);
}

function parseSystemText(value: string | undefined, name: string, at: number): Known<string> {
  if (value === undefined || value === "absent") {
    return missing(name);
  }
  return known(value, at);
}

export function parseSystemFacts(text: string, at: number): SystemFacts {
  const values = parseLines(text);
  const get = (name: string): string | undefined => {
    const value = values.get(name);
    return value === undefined || value.length === 0 ? undefined : value;
  };
  return {
    processor: parseProcessor(get("processor"), "processor", at),
    processors: parseInteger(get("processors"), "processors", at, false),
    memoryBytes: parseInteger(get("memory_bytes"), "memory_bytes", at, false),
    system: parseSystemText(get("system"), "system", at),
    podmanAppArmorProfile: parseProfile(
      get("podman_apparmor_profile"),
      "podman_apparmor_profile",
      at,
    ),
    maxUserNamespaces: parseInteger(get("max_user_namespaces"), "max_user_namespaces", at, true),
    tunDevice: parseDeviceMode(get("tun_device"), "tun_device", at),
    fuseDevice: parseDeviceMode(get("fuse_device"), "fuse_device", at),
    kernelSeccomp: parseBoolean(get("kernel_seccomp"), "kernel_seccomp", at),
    appArmorRestrictsUserNamespaces: parseAppArmor(
      get("apparmor_restricts_user_namespaces"),
      "apparmor_restricts_user_namespaces",
      at,
    ),
    endsProcessesAtLogout: parseBoolean(
      get("ends_processes_at_logout"),
      "ends_processes_at_logout",
      at,
    ),
  };
}

export async function readSystemFacts(
  route: HostRoute,
  clock: Clock,
): Promise<Outcome<SystemFacts, never>> {
  const result = await readHostProgram(
    route,
    clock,
    ["sh", "-c", SYSTEM_READ_SCRIPT],
    SYSTEM_READ_LIMIT_MS,
  );
  switch (result.kind) {
    case "failure":
      return result;
    case "unknown":
      return result;
    case "success": {
      const text = new TextDecoder().decode(result.value.stdout);
      return success(parseSystemFacts(text, clock.now()));
    }
    default:
      return assertNever(result);
  }
}
