import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { type Known, known, notKnown } from "../../shared/known";
import { readHostProgram } from "../engine-results/engine";
import type { HostRoute } from "../transport/host-command";

export const LOAD_READ_LIMIT_MS = 25000; // HST-41

export type HostLoad = {
  processorLoad: Known<number>;
  freeMemoryBytes: Known<number>;
  freeVolumeBytes: Known<number>;
  startsInProgress: number;
  failedStarts: number;
};

const LOAD_SCRIPT = String.raw`load=$(awk '{print $1; exit}' /proc/loadavg 2>/dev/null) || load=
printf 'processor_load=%s\n' "$load"
memory=$(awk '/^MemAvailable:/ {printf "%.0f", $2 * 1024; exit}' /proc/meminfo 2>/dev/null) || memory=
printf 'free_memory_bytes=%s\n' "$memory"`;

const VOLUME_SCRIPT = String.raw`volume=$(df -P -k "$1" 2>/dev/null | awk 'NR == 2 {printf "%.0f", $4 * 1024; exit}') || volume=
printf 'free_volume_bytes=%s\n' "$volume"`;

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

function readNumber(values: Values, name: string, at: number): Known<number> {
  const text = values.get(name);
  if (text === undefined || text.length === 0) {
    return notKnown(`the host did not give ${name}`);
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return notKnown(`the host did not give ${name}`);
  }
  return known(value, at);
}

export async function readLoad(
  route: HostRoute,
  clock: Clock,
  volumeLocation: Known<string>,
  starts: { inProgress: number; failedInLastHour: number },
): Promise<HostLoad> {
  const script = volumeLocation.known ? `${LOAD_SCRIPT}\n${VOLUME_SCRIPT}` : LOAD_SCRIPT;
  const argv = volumeLocation.known
    ? ["sh", "-c", script, "sh", volumeLocation.value]
    : ["sh", "-c", script, "sh"];
  const result = await readHostProgram(route, clock, argv, LOAD_READ_LIMIT_MS);
  switch (result.kind) {
    case "failure":
    case "unknown": {
      const cause = result.message;
      return {
        processorLoad: notKnown(cause),
        freeMemoryBytes: notKnown(cause),
        freeVolumeBytes: notKnown(cause),
        startsInProgress: starts.inProgress,
        failedStarts: starts.failedInLastHour,
      };
    }
    case "success": {
      const at = clock.now();
      const values = parseLines(new TextDecoder().decode(result.value.stdout));
      return {
        processorLoad: readNumber(values, "processor_load", at),
        freeMemoryBytes: readNumber(values, "free_memory_bytes", at),
        freeVolumeBytes: volumeLocation.known
          ? readNumber(values, "free_volume_bytes", at)
          : notKnown("the location of the volumes is not known"),
        startsInProgress: starts.inProgress,
        failedStarts: starts.failedInLastHour,
      };
    }
    default:
      return assertNever(result);
  }
}
