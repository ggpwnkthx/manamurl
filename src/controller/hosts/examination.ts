import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { IdSource } from "../../shared/id-source";
import { type Known, known, notKnown } from "../../shared/known";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostRoute } from "../transport/host-command";
import type { EngineFacts } from "./engine-facts";
import { readOrMakeHostMark } from "./host-mark";
import type { HostRecords } from "./host-records";
import { type EnginePrograms, engineCauses, selectEngine } from "./select-engine";
import { readSystemFacts, type SystemFacts } from "./system-facts";

export type HostFacts = {
  engine: EngineFacts;
  system: SystemFacts;
  mark: Known<string>;
  at: number;
};

export type HostAccess = {
  route: HostRoute;
  programs: EnginePrograms;
  clock: Clock;
  ids: IdSource;
};

export type ExaminationFailure = "no_engine_answers" | "absent" | "same_engine";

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

  const at = access.clock.now();
  const markResult = await readOrMakeHostMark(access.programs[engine.kind], access.ids);
  let mark: Known<string>;
  switch (markResult.kind) {
    case "success": {
      const value = markResult.value;
      const current = records.get(hostId);
      if (!current.found) {
        return failure("absent", `There is no host ${hostId}.`);
      }
      if (current.item.mark === undefined) {
        const other = records.list().find((entry) => entry.id !== hostId && entry.mark === value);
        if (other !== undefined) {
          return failure("same_engine", `the host "${other.name}" has the same engine`);
        }
        const updated = await records.update(hostId, (old) => {
          if (old.mark !== undefined) {
            return old;
          }
          return { ...old, mark: value };
        });
        switch (updated.kind) {
          case "success":
            if (updated.value.mark === value) {
              mark = known(value, at);
            } else if (updated.value.mark !== undefined) {
              mark = notKnown("the engine has the mark of a different host");
            } else {
              throw new Bug("the host record has no mark after the update");
            }
            break;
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
      } else if (current.item.mark === value) {
        mark = known(value, at);
      } else {
        mark = notKnown("the engine has the mark of a different host");
      }
      break;
    }
    case "failure":
    case "unknown":
      mark = notKnown(markResult.message);
      break;
    default:
      return assertNever(markResult);
  }

  return success({ engine, system, mark, at });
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
