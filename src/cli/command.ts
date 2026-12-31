import { parseArgs } from "node:util";
import type { ApiError } from "../shared/api/errors";
import { assertNever, Bug } from "../shared/bug";
import type { Clock } from "../shared/clock";
import type { IdSource } from "../shared/id-source";
import { failure, type Outcome, success } from "../shared/outcome";
import type { ApiClient } from "./api-client";
import { STATUS_COMMANDS } from "./commands/status";

export { commandFailure } from "./command-failure";

export type OptionSpec = { name: string; value?: string; help: string };

export type CommandInput = {
  args: string[];
  options: Map<string, string | true>;
  json: boolean;
};

export type CliContext = {
  env: Record<string, string | undefined>;
  stdin: NodeJS.ReadStream;
  stdout: NodeJS.WritableStream;
  stderr: NodeJS.WritableStream;
  cwd: string;
  clock: Clock;
  ids: IdSource;
  connect(): Promise<Outcome<ApiClient, string>>;
};

export type CommandResult =
  | { kind: "success" | "wait"; data: unknown; text: string }
  | { kind: "failure" | "not-known"; error: ApiError };

export type CommandSpec = {
  path: string[];
  syntax: string;
  summary: string;
  positionals: { min: number; max: number };
  options: OptionSpec[];
  validate?(input: CommandInput): string | undefined;
  run(input: CommandInput, context: CliContext): Promise<CommandResult>;
};

export const COMMANDS: CommandSpec[] = [...STATUS_COMMANDS];

function findCommand(words: string[]): CommandSpec | undefined {
  let match: CommandSpec | undefined;
  for (const spec of COMMANDS) {
    if (match !== undefined && spec.path.length <= match.path.length) {
      continue;
    }
    if (spec.path.every((part, index) => words[index] === part)) {
      match = spec;
    }
  }
  return match;
}

type ParseArgsError = { code: string; message: string };

function parseArgsErrorOf(error: unknown): ParseArgsError | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  const record = error as { code?: unknown; message?: unknown };
  if (typeof record.code !== "string" || typeof record.message !== "string") {
    return undefined;
  }
  return { code: record.code, message: record.message };
}

function optionNameOf(message: string): string {
  const match = /'([^']+)'/.exec(message);
  const quoted = match?.[1] ?? "";
  const name = (quoted.split(/[\s,]/)[0] ?? quoted).trim();
  if (name.startsWith("-")) {
    return name;
  }
  return name.length === 1 ? `-${name}` : name;
}

function parseArgsMessage(parseError: ParseArgsError): string {
  const option = optionNameOf(parseError.message);
  if (parseError.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION") {
    return `Unknown option: ${option}`;
  }
  if (parseError.code === "ERR_PARSE_ARGS_INVALID_OPTION_VALUE") {
    if (parseError.message.includes("does not take an argument")) {
      return `The option ${option} takes no value.`;
    }
    return `The option ${option} needs a value.`;
  }
  return parseError.message;
}

export function parseCommand(
  argv: string[],
): Outcome<{ spec: CommandSpec; input: CommandInput }, "usage"> {
  const spec = findCommand(argv);
  if (spec === undefined) {
    return failure("usage", `Unknown command: ${argv[0] ?? ""}`);
  }

  const config: Record<string, { type: "string" | "boolean" }> = {
    json: { type: "boolean" },
  };
  const optionForKey = new Map<string, OptionSpec>();
  for (const option of spec.options) {
    const key = option.name.replace(/^-+/, "");
    config[key] = { type: option.value === undefined ? "boolean" : "string" };
    optionForKey.set(key, option);
  }

  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: argv.slice(spec.path.length),
      options: config,
      strict: true,
      allowPositionals: true,
    });
  } catch (error) {
    const parseError = parseArgsErrorOf(error);
    if (parseError !== undefined) {
      return failure("usage", parseArgsMessage(parseError));
    }
    throw new Bug("parseArgs gave an error that is not an Error.");
  }

  const options = new Map<string, string | true>();
  for (const [key, option] of optionForKey) {
    const value = parsed.values[key];
    if (typeof value === "string") {
      options.set(option.name, value);
    } else if (value === true) {
      options.set(option.name, true);
    }
  }
  const input: CommandInput = {
    args: parsed.positionals,
    options,
    json: parsed.values.json === true,
  };

  if (input.args.length < spec.positionals.min) {
    return failure("usage", `An argument is missing. Syntax: ${spec.syntax}`);
  }
  if (input.args.length > spec.positionals.max) {
    const argument = input.args[spec.positionals.max] ?? "";
    return failure("usage", `Too many arguments: ${argument}`);
  }
  const validation = spec.validate?.(input);
  if (validation !== undefined) {
    return failure("usage", validation);
  }
  return success({ spec, input });
}

function formatCommandHelp(spec: CommandSpec): string {
  const lines = [spec.syntax, spec.summary];
  for (const option of spec.options) {
    const value = option.value === undefined ? "" : ` ${option.value}`;
    lines.push(`  ${option.name}${value}  ${option.help}`);
  }
  return lines.join("\n");
}

function formatCommandList(): string {
  return COMMANDS.map((spec) => `${spec.syntax}  ${spec.summary}`).join("\n");
}

function splitAtSeparator(argv: string[]): { before: string[]; separator: string[] } {
  const index = argv.indexOf("--");
  if (index === -1) {
    return { before: argv, separator: [] };
  }
  return { before: argv.slice(0, index), separator: argv.slice(index) };
}

function isHelpRequest(argv: string[]): boolean {
  const { before } = splitAtSeparator(argv);
  return (
    before.includes("--help") ||
    before.includes("-h") ||
    before[0] === "help" ||
    before[before.length - 1] === "help"
  );
}

function wordsWithoutHelp(argv: string[]): string[] {
  const { before, separator } = splitAtSeparator(argv);
  let words = before.filter((word) => word !== "--help" && word !== "-h");
  if (words[0] === "help") {
    words = words.slice(1);
  } else if (words.length > 0 && words[words.length - 1] === "help") {
    words = words.slice(0, -1);
  }
  return [...words, ...separator];
}

function writeText(stream: NodeJS.WritableStream, text: string): void {
  if (text.length === 0) {
    return;
  }
  stream.write(text.endsWith("\n") ? text : `${text}\n`);
}

function writeError(stream: NodeJS.WritableStream, error: ApiError): void {
  stream.write(`${error.what}\n${error.cause}\n${error.next}\n`);
}

function writeResult(result: CommandResult, context: CliContext): number {
  switch (result.kind) {
    case "success":
    case "wait":
      writeText(context.stdout, result.text);
      return 0;
    case "failure":
    case "not-known":
      writeError(context.stderr, result.error);
      return 1;
    default:
      return assertNever(result);
  }
}

export async function runCommand(argv: string[], context: CliContext): Promise<number> {
  if (isHelpRequest(argv)) {
    const words = wordsWithoutHelp(argv);
    if (words.length === 0) {
      writeText(context.stdout, formatCommandList());
      return 0;
    }
    const spec = findCommand(words);
    if (spec === undefined) {
      context.stderr.write(`Unknown command: ${words[0] ?? ""}\n`);
      return 1;
    }
    writeText(context.stdout, formatCommandHelp(spec));
    return 0;
  }

  const parsed = parseCommand(argv);
  switch (parsed.kind) {
    case "failure":
      context.stderr.write(`${parsed.message}\n`);
      return 1;
    case "success": {
      const result = await parsed.value.spec.run(parsed.value.input, context);
      return writeResult(result, context);
    }
    case "unknown":
      throw new Bug("parseCommand gave an unknown result.");
    default:
      return assertNever(parsed);
  }
}
