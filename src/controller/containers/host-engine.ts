import { assertNever } from "../../shared/bug";
import {
  ABSENT,
  type Found,
  failure,
  found,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import type { EngineRefusal, ObjectKind } from "../engine-results/classify";
import {
  changeEngine,
  type EngineAccess,
  readEngine,
  readHostProgram,
} from "../engine-results/engine";
import { inspectObject } from "../engine-results/objects";
import type { EngineFacts } from "../hosts/engine-facts";
import type { SystemFacts } from "../hosts/system-facts";
import { type ByteProcess, openHostStream, runHostCommand } from "../transport/host-command";

export type HostEngineFacts = {
  engine: "podman" | "docker";
  version: string;
  architecture: "x86_64" | "arm64";
  seccomp: "yes" | "no" | "not_known";
  appArmor: "yes" | "no" | "not_known";
};

export type EngineOutput = { stdout: string; stderr: string };

export type ProgramResult = { exitCode: number; stdout: string; stderr: string };

export type HostEngineRefusal = EngineRefusal | "absent";

export type EngineReply = Promise<Outcome<EngineOutput, HostEngineRefusal>>;

export type ProgramReply = Promise<Outcome<ProgramResult, never>>;

export type InspectReply = Promise<Outcome<Found<unknown>, EngineRefusal>>;

export type FileReply = Promise<Outcome<string, never>>;

export interface HostEngine {
  readonly facts: HostEngineFacts;
  read(args: string[]): EngineReply;
  change(args: string[], stdin?: string): EngineReply;
  run(args: string[], stdin?: string): ProgramReply;
  inspect(kind: ObjectKind, name: string): InspectReply;
  readHostFile(path: string): FileReply;
  openStream(args: string[]): ByteProcess;
}

function yesNoNotKnown(
  value: { readonly known: true; readonly value: boolean } | { readonly known: false },
): "yes" | "no" | "not_known" {
  if (!value.known) {
    return "not_known";
  }
  return value.value ? "yes" : "no";
}

export function hostEngineFacts(
  engine: EngineFacts,
  system: SystemFacts,
): Outcome<HostEngineFacts, never> {
  if (!system.processor.known) {
    return unknown("no_answer", "the processor type of the host is not known");
  }
  return success({
    engine: engine.kind,
    version: engine.version.known ? engine.version.value : "not known",
    architecture: system.processor.value,
    seccomp: yesNoNotKnown(engine.seccomp),
    appArmor: yesNoNotKnown(engine.apparmor),
  });
}

export function openHostEngine(access: EngineAccess, facts: HostEngineFacts): HostEngine {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  function engineReply(
    result: Outcome<Found<{ stdout: Uint8Array; stderr: string }>, EngineRefusal>,
  ): Outcome<EngineOutput, HostEngineRefusal> {
    switch (result.kind) {
      case "failure":
        return result;
      case "unknown":
        return result;
      case "success": {
        if (!result.value.found) {
          return failure("absent", "the engine has no such object");
        }
        return success({
          stdout: decoder.decode(result.value.item.stdout),
          stderr: result.value.item.stderr,
        });
      }
      default:
        return assertNever(result);
    }
  }

  return {
    facts,
    async read(args: string[]): EngineReply {
      return engineReply(await readEngine(access, { args }));
    },
    async change(args: string[], stdin?: string): EngineReply {
      return engineReply(
        await changeEngine(access, {
          args,
          ...(stdin === undefined ? {} : { stdin: encoder.encode(stdin) }),
        }),
      );
    },
    async run(args: string[], stdin?: string): ProgramReply {
      const result = await runHostCommand(
        access.route,
        {
          argv: [access.program, ...args],
          timeLimitMs: 120000,
          ...(stdin === undefined ? {} : { stdin: encoder.encode(stdin) }),
        },
        access.clock,
      );
      switch (result.kind) {
        case "failure":
          return result;
        case "unknown":
          return result;
        case "success": {
          const output = result.value;
          return success({
            exitCode: output.exitCode,
            stdout: decoder.decode(output.stdout),
            stderr: output.stderr,
          });
        }
        default:
          return assertNever(result);
      }
    },
    async inspect(kind: ObjectKind, name: string): InspectReply {
      const result = await inspectObject(access, { kind, name });
      switch (result.kind) {
        case "failure":
          return result;
        case "unknown":
          return result;
        case "success": {
          if (!result.value.found) {
            return success(ABSENT);
          }
          return success(found(result.value.item.raw));
        }
        default:
          return assertNever(result);
      }
    },
    async readHostFile(path: string): FileReply {
      const result = await readHostProgram(access.route, access.clock, ["cat", "--", path], 60000);
      switch (result.kind) {
        case "failure":
          return result;
        case "unknown":
          return result;
        case "success":
          return success(decoder.decode(result.value.stdout));
        default:
          return assertNever(result);
      }
    },
    openStream(args: string[]): ByteProcess {
      return openHostStream(access.route, [access.program, ...args]);
    },
  };
}
