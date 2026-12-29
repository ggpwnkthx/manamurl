import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { type Known, known, notKnown } from "../../shared/known";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostRoute } from "../transport/host-command";
import type { EngineFacts } from "./engine-facts";
import type { HostRecords } from "./host-records";
import { type EnginePrograms, engineCauses, selectEngine } from "./select-engine";
import { readSystemFacts, type SystemFacts } from "./system-facts";

export type HostFacts = { engine: EngineFacts; system: SystemFacts; at: number };

export type HostAccess = { route: HostRoute; programs: EnginePrograms; clock: Clock };

export type ExaminationFailure = "no_engine_answers" | "absent";

export const MINIMUM_ENGINE_VERSIONS = { podman: "4.9", docker: "27.1" }; // PRD-26, table 5 of Product definition

function systemUnknown(cause: string): SystemFacts {
  return {
    processor: notKnown(cause),
    processors: notKnown(cause),
    memoryBytes: notKnown(cause),
    system: notKnown(cause),
    podmanAppArmorProfile: notKnown(cause),
    maxUserNamespaces: notKnown(cause),
    tunDevice: notKnown(cause),
    fuseDevice: notKnown(cause),
    kernelSeccomp: notKnown(cause),
    appArmorRestrictsUserNamespaces: notKnown(cause),
    endsProcessesAtLogout: notKnown(cause),
  };
}

function notSelected(
  selection: Awaited<ReturnType<typeof selectEngine>>,
  wanted: "podman" | "docker",
): Outcome<never, ExaminationFailure> {
  const allNoEngineProgram =
    selection.attempts.length > 0 &&
    selection.attempts.every(
      (attempt) =>
        attempt.result.kind === "unknown" && attempt.result.cause === "no_engine_program",
    );
  if (allNoEngineProgram) {
    const lines = engineCauses(selection.attempts)
      .map((entry) => `${entry.engine}: ${entry.cause}`)
      .join("\n");
    return failure("no_engine_answers", "no engine program answers on this host", lines);
  }
  const attempt = selection.attempts.find((entry) => entry.kind === wanted);
  if (attempt === undefined) {
    throw new Bug(`the ${wanted} engine attempt is missing`);
  }
  const result = attempt.result;
  switch (result.kind) {
    case "failure":
      return unknown("error_text_not_known", result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    case "success":
      throw new Bug(`the ${wanted} engine answered but was not selected`);
    default:
      return assertNever(result);
  }
}

export async function examineHost(
  access: HostAccess,
  records: HostRecords,
  hostId: string,
): Promise<Outcome<HostFacts, ExaminationFailure>> {
  const existing = records.get(hostId);
  if (!existing.found) {
    return failure("absent", `There is no host ${hostId}.`);
  }
  const record = existing.item;
  const [systemResult, selection] = await Promise.all([
    readSystemFacts(access.route, access.clock),
    selectEngine(access.programs, record.engine),
  ]);

  let engine: EngineFacts;
  const selected = selection.selected;
  if (selected.found) {
    engine = selected.item;
  } else {
    return notSelected(selection, record.engine ?? "podman");
  }

  let system: SystemFacts;
  switch (systemResult.kind) {
    case "success":
      system = systemResult.value;
      break;
    case "unknown":
      system = systemUnknown(systemResult.message);
      break;
    case "failure":
      return assertNever(systemResult.reason);
    default:
      return assertNever(systemResult);
  }

  if (record.engine === undefined) {
    const updated = await records.update(hostId, (old) => {
      if (old.engine !== undefined) {
        return old;
      }
      return { ...old, engine: engine.kind };
    });
    switch (updated.kind) {
      case "success": {
        const storedEngine = updated.value.engine;
        if (storedEngine === undefined) {
          throw new Bug("the host record has no engine after the update");
        }
        if (storedEngine !== engine.kind) {
          const fresh = await selectEngine(access.programs, storedEngine);
          if (fresh.selected.found) {
            engine = fresh.selected.item;
          } else {
            return notSelected(fresh, storedEngine);
          }
        }
        break;
      }
      case "failure":
        if (updated.reason === "absent") {
          return failure("absent", `There is no host ${hostId}.`);
        }
        return unknown("error_text_not_known", updated.message, updated.externalText);
      case "unknown":
        return unknown(updated.cause, updated.message, updated.externalText);
      default:
        return assertNever(updated);
    }
  }

  return success({ engine, system, at: access.clock.now() });
}

function firstTwoNumbers(text: string): readonly [number, number] | undefined {
  const match = /^(\d+)\.(\d+)(?:\.|$)/.exec(text);
  if (match === null) {
    return undefined;
  }
  const majorText = match[1];
  const minorText = match[2];
  if (majorText === undefined || minorText === undefined) {
    return undefined;
  }
  const major = Number(majorText);
  const minor = Number(minorText);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor)) {
    return undefined;
  }
  return [major, minor];
}

export function engineIsOldEnough(facts: EngineFacts): Known<boolean> {
  if (!facts.version.known) {
    return notKnown(facts.version.cause);
  }
  const version = firstTwoNumbers(facts.version.value);
  if (version === undefined) {
    return notKnown("the engine version is not readable");
  }
  const minimum = firstTwoNumbers(MINIMUM_ENGINE_VERSIONS[facts.kind]);
  if (minimum === undefined) {
    throw new Bug(`the minimum version of ${facts.kind} is not readable`);
  }
  const major = version[0];
  const minor = version[1];
  const minimumMajor = minimum[0];
  const minimumMinor = minimum[1];
  const oldEnough = major > minimumMajor || (major === minimumMajor && minor >= minimumMinor);
  return known(oldEnough, facts.version.at);
}
