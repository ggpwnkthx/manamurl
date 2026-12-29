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
  return result.kind === "success" ? found(result.value) : ABSENT;
}

function chooseSelection(
  podman: Outcome<EngineFacts, EngineRefusal>,
  docker: Outcome<EngineFacts, EngineRefusal>,
): Found<EngineFacts> {
  const podmanFacts = podman.kind === "success" ? podman.value : undefined;
  const dockerFacts = docker.kind === "success" ? docker.value : undefined;
  if (podmanFacts?.rootless.known === true && podmanFacts.rootless.value) {
    return found(podmanFacts);
  }
  if (dockerFacts !== undefined) {
    return found(dockerFacts);
  }
  if (podmanFacts !== undefined) {
    return found(podmanFacts);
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
    if (result.kind === "success") {
      continue;
    }
    const cause =
      result.externalText === undefined
        ? result.message
        : `${result.message}: ${result.externalText}`;
    causes.push({
      engine: attempt.kind === "podman" ? "Podman" : "Docker",
      cause,
    });
  }
  return causes;
}
