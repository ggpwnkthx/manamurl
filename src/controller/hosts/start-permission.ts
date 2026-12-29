import { failure, type Outcome, success } from "../../shared/outcome";
import type { HostRecord } from "../../shared/records/hosts";
import { engineIsOldEnough, MINIMUM_ENGINE_VERSIONS } from "./examination";
import type { HostStatus } from "./host-state";

export type StartRefusal =
  | "host_not_online"
  | "engine_too_old"
  | "engine_version_not_known"
  | "seccomp_absent"
  | "seccomp_not_known"
  | "mark_not_known";

export type StartWarning = { warning: "little_free_space"; message: string };

export const LOW_VOLUME_SPACE_BYTES = 5_000_000_000; // HST-44

function refusalMessage(hostName: string, cause: string, nextStep: string): string {
  return `No workspace can start on the host "${hostName}". Cause: ${cause} Next step: ${nextStep}`;
}

export function mayStartOn(
  host: HostRecord,
  status: HostStatus,
): Outcome<StartWarning[], StartRefusal> {
  if (status.state !== "online" || status.facts === undefined) {
    return failure(
      "host_not_online",
      refusalMessage(host.name, "The host is not online.", 'Run "manamurl status" to see why.'),
    );
  }
  const facts = status.facts;

  const oldEnough = engineIsOldEnough(facts.engine);
  if (!oldEnough.known) {
    return failure(
      "engine_version_not_known",
      refusalMessage(
        host.name,
        "The version of the engine is not known.",
        `Run "manamurl host probe ${host.name}" and correct the host.`,
      ),
    );
  }
  if (!oldEnough.value) {
    if (!facts.engine.version.known) {
      return failure(
        "engine_version_not_known",
        refusalMessage(
          host.name,
          "The version of the engine is not known.",
          `Run "manamurl host probe ${host.name}" and correct the host.`,
        ),
      );
    }
    const engineName = facts.engine.kind === "podman" ? "Podman" : "Docker";
    const minimum = MINIMUM_ENGINE_VERSIONS[facts.engine.kind];
    return failure(
      "engine_too_old",
      refusalMessage(
        host.name,
        `${engineName} ${facts.engine.version.value} is older than ${minimum}.`,
        "Install a newer engine on the host.",
      ),
    );
  }

  const engineSeccomp = facts.engine.seccomp;
  const kernelSeccomp = facts.system.kernelSeccomp;
  if (
    (engineSeccomp.known && !engineSeccomp.value) ||
    (kernelSeccomp.known && !kernelSeccomp.value)
  ) {
    return failure(
      "seccomp_absent",
      refusalMessage(
        host.name,
        "The host has no seccomp.",
        `Run "manamurl host probe ${host.name}" and correct the host.`,
      ),
    );
  }
  if (!engineSeccomp.known || !kernelSeccomp.known) {
    return failure(
      "seccomp_not_known",
      refusalMessage(
        host.name,
        "It is not known if the host has seccomp.",
        `Run "manamurl host probe ${host.name}" and correct the host.`,
      ),
    );
  }

  if (!facts.mark.known) {
    return failure(
      "mark_not_known",
      refusalMessage(
        host.name,
        "The mark of the engine is not known.",
        `Run "manamurl host probe ${host.name}" and correct the host.`,
      ),
    );
  }

  const warnings: StartWarning[] = [];
  const freeVolume = status.load?.freeVolumeBytes;
  if (freeVolume?.known && freeVolume.value < LOW_VOLUME_SPACE_BYTES) {
    const gigabytes = (freeVolume.value / 1_000_000_000).toFixed(1);
    warnings.push({
      warning: "little_free_space",
      message: `The host "${host.name}" has ${gigabytes} GB of free space for volumes.`,
    });
  }
  return success(warnings);
}
