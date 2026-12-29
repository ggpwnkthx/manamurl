import { assertNever } from "../../shared/bug";
import type { EngineAccess } from "../engine-results/engine";
import { readEngineFacts } from "../hosts/engine-facts";
import type { EnginePrograms } from "../hosts/select-engine";

export type ProgramReport = {
  program: "podman" | "docker";
  result: "found" | "absent" | "not known";
  detail: string;
};

async function examineProgram(engine: EngineAccess): Promise<ProgramReport> {
  const result = await readEngineFacts(engine);
  switch (result.kind) {
    case "success": {
      const version = result.value.version;
      return {
        program: engine.kind,
        result: "found",
        detail: version.known ? version.value : version.cause,
      };
    }
    case "failure":
      return {
        program: engine.kind,
        result: "not known",
        detail: result.message,
      };
    case "unknown":
      if (result.cause === "no_engine_program") {
        return {
          program: engine.kind,
          result: "absent",
          detail: result.message,
        };
      }
      return {
        program: engine.kind,
        result: "not known",
        detail: result.message,
      };
    default:
      return assertNever(result);
  }
}

export async function examineEngines(programs: EnginePrograms): Promise<ProgramReport[]> {
  return await Promise.all([examineProgram(programs.podman), examineProgram(programs.docker)]);
}

export function firstStartText(reports: readonly ProgramReport[]): string[] {
  const lines = reports.map((report) => `${report.program}: ${report.result} (${report.detail})`);
  if (!reports.some((report) => report.result === "found")) {
    lines.push(
      'Next step: add a remote host with "manamurl host add <user@host>", or install Podman 4.9 or newer.',
    );
  }
  return lines;
}

export function examineTools(
  find: (program: string) => boolean,
): { program: "git" | "ssh"; neededFor: string }[] {
  const absent: { program: "git" | "ssh"; neededFor: string }[] = [];
  if (!find("git")) {
    absent.push({ program: "git", neededFor: "to add projects and to publish work" });
  }
  if (!find("ssh")) {
    absent.push({ program: "ssh", neededFor: "to use a remote host" });
  }
  return absent;
}
