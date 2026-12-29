import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { ABSENT, type Found, found, type Outcome } from "../../shared/outcome";
import type { EngineRefusal } from "../engine-results/classify";
import type { EngineAccess } from "../engine-results/engine";
import type { HostRoute } from "../transport/host-command";
import { type EngineFacts, readEngineFacts } from "./engine-facts";

export type EnginePrograms = {
  podman: EngineAccess;
  docker: EngineAccess;
};

export function enginePrograms(route: HostRoute, clock: Clock): EnginePrograms {
  return {
    podman: { kind: "podman", program: "podman", route, clock },
    docker: { kind: "docker", program: "docker", route, clock },
  };
}

export type EngineAttempt = {
  kind: "podman" | "docker";
  result: Outcome<EngineFacts, EngineRefusal>;
};

export type Selection = {
  selected: Found<EngineFacts>;
  attempts: EngineAttempt[];
};

async function attemptEngine(engine: EngineAccess): Promise<EngineAttempt> {
  const result = await readEngineFacts(engine);
  return { kind: engine.kind, result };
}

function selectedFromResult(result: Outcome<EngineFacts, EngineRefusal>): Found<EngineFacts> {
  switch (result.kind) {
    case "success":
      return found(result.value);
    case "failure":
    case "unknown":
      return ABSENT;
    default:
      return assertNever(result);
  }
}

function chooseSelection(
  podman: Outcome<EngineFacts, EngineRefusal>,
  docker: Outcome<EngineFacts, EngineRefusal>,
): Found<EngineFacts> {
  const podmanSelected = selectedFromResult(podman);
  const dockerSelected = selectedFromResult(docker);
  if (
    podmanSelected.found &&
    podmanSelected.item.rootless.known &&
    podmanSelected.item.rootless.value === true
  ) {
    return found(podmanSelected.item);
  }
  if (dockerSelected.found) {
    return found(dockerSelected.item);
  }
  if (podmanSelected.found) {
    return found(podmanSelected.item);
  }
  return ABSENT;
}

export async function selectEngine(
  programs: EnginePrograms,
  stored: "podman" | "docker" | undefined,
): Promise<Selection> {
  if (stored !== undefined) {
    const attempt = await attemptEngine(stored === "podman" ? programs.podman : programs.docker);
    return {
      selected: selectedFromResult(attempt.result),
      attempts: [attempt],
    };
  }
  const [podmanAttempt, dockerAttempt] = await Promise.all([
    attemptEngine(programs.podman),
    attemptEngine(programs.docker),
  ]);
  return {
    selected: chooseSelection(podmanAttempt.result, dockerAttempt.result),
    attempts: [podmanAttempt, dockerAttempt],
  };
}

export function engineCauses(
  attempts: readonly EngineAttempt[],
): { engine: "Podman" | "Docker"; cause: string }[] {
  const causes: { engine: "Podman" | "Docker"; cause: string }[] = [];
  for (const attempt of attempts) {
    const result = attempt.result;
    switch (result.kind) {
      case "success":
        continue;
      case "failure":
      case "unknown": {
        const cause =
          result.externalText === undefined
            ? result.message
            : `${result.message}: ${result.externalText}`;
        causes.push({
          engine: attempt.kind === "podman" ? "Podman" : "Docker",
          cause,
        });
        break;
      }
      default:
        return assertNever(result);
    }
  }
  return causes;
}
