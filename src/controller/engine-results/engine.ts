import type { z } from "zod";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import {
  ABSENT,
  CAUSE_TEXT,
  type Found,
  failure,
  found,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import {
  type CommandOutput,
  type HostCommand,
  type HostRoute,
  runHostCommand,
} from "../transport/host-command";
import { classifyAnswer, type EngineAnswer, type EngineKind, type EngineRefusal } from "./classify";

export const READ_TIME_LIMIT_MS = 60000; // ENG-2
export const CHANGE_TIME_LIMIT_MS = 120000; // ENG-2

export type EngineAccess = {
  kind: EngineKind;
  program: string;
  route: HostRoute;
  clock: Clock;
  observe?: (argv: readonly string[], timeLimitMs: number | null) => void;
};

export type EngineCall = {
  args: readonly string[];
  stdin?: Uint8Array;
  signal?: AbortSignal;
  timeLimitMs?: number;
  onOutput?: HostCommand["onOutput"];
};

async function runEngine(
  engine: EngineAccess,
  call: EngineCall,
  defaultTimeLimitMs: number,
): Promise<Outcome<CommandOutput, never>> {
  const argv = [engine.program, ...call.args];
  const timeLimitMs = call.timeLimitMs ?? defaultTimeLimitMs;
  engine.observe?.(argv, timeLimitMs);
  const command: HostCommand = {
    argv,
    timeLimitMs,
    ...(call.stdin === undefined ? {} : { stdin: call.stdin }),
    ...(call.signal === undefined ? {} : { signal: call.signal }),
    ...(call.onOutput === undefined ? {} : { onOutput: call.onOutput }),
  };
  return await runHostCommand(engine.route, command, engine.clock);
}

function resultFromAnswer(
  answer: EngineAnswer,
  output: CommandOutput,
): Outcome<Found<CommandOutput>, EngineRefusal> {
  switch (answer.kind) {
    case "done":
      return success(found(output));
    case "absent":
      return success(ABSENT);
    case "refused":
      return failure(answer.reason, "the engine refused the command", output.stderr);
    case "no_answer":
      return unknown(answer.cause, CAUSE_TEXT[answer.cause], output.stderr);
    default:
      return assertNever(answer);
  }
}

export async function readEngine(
  engine: EngineAccess,
  call: EngineCall,
): Promise<Outcome<Found<CommandOutput>, EngineRefusal>> {
  const result = await runEngine(engine, call, READ_TIME_LIMIT_MS);
  switch (result.kind) {
    case "unknown":
      return result;
    case "failure":
      return result;
    case "success": {
      const output = result.value;
      return resultFromAnswer(classifyAnswer(output), output);
    }
    default:
      return assertNever(result);
  }
}

export async function changeEngine(
  engine: EngineAccess,
  call: EngineCall,
): Promise<Outcome<Found<CommandOutput>, EngineRefusal>> {
  const result = await runEngine(engine, call, CHANGE_TIME_LIMIT_MS);
  switch (result.kind) {
    case "unknown":
      return result;
    case "failure":
      return result;
    case "success": {
      const output = result.value;
      return resultFromAnswer(classifyAnswer(output), output);
    }
    default:
      return assertNever(result);
  }
}

export async function readHostProgram(
  route: HostRoute,
  clock: Clock,
  argv: readonly string[],
  timeLimitMs: number,
): Promise<Outcome<CommandOutput, never>> {
  const result = await runHostCommand(route, { argv, timeLimitMs }, clock);
  switch (result.kind) {
    case "failure":
      return result;
    case "unknown":
      return result;
    case "success": {
      const output = result.value;
      if (output.exitCode !== 0) {
        return unknown("error_text_not_known", CAUSE_TEXT.error_text_not_known, output.stderr);
      }
      return success(output);
    }
    default:
      return assertNever(result);
  }
}

export function parseJsonOutput<T>(output: CommandOutput, schema: z.ZodType<T>): Outcome<T, never> {
  const text = new TextDecoder().decode(output.stdout);
  const excerpt = text.slice(0, 200);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  const checked = schema.safeParse(parsed);
  if (!checked.success) {
    return unknown("bad_answer", CAUSE_TEXT.bad_answer, excerpt);
  }
  return success(checked.data);
}
