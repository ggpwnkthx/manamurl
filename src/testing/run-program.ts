import { failure, type Outcome, success, unknown } from "../shared/outcome";

export async function runProgram(
  argv: string[],
  options?: {
    env?: Record<string, string>;
    stdin?: string;
    cwd?: string;
    timeoutMs?: number;
  },
): Promise<Outcome<{ exitCode: number; stdout: string; stderr: string }, "not_found">> {
  const programName = argv[0] ?? "";
  const timeoutMs = options?.timeoutMs ?? 30000;
  const environment = options?.env === undefined ? undefined : { ...process.env, ...options.env };
  let child: Bun.Subprocess<"pipe", "pipe", "pipe">;
  try {
    child = Bun.spawn(argv, {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      timeout: timeoutMs,
      ...(options?.cwd === undefined ? {} : { cwd: options.cwd }),
      ...(environment === undefined ? {} : { env: environment }),
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return failure("not_found", `The program ${programName} does not exist.`);
    }
    return unknown("no_answer", error instanceof Error ? error.message : String(error));
  }

  if (options?.stdin !== undefined) {
    child.stdin.write(options.stdin);
  }
  child.stdin.end();

  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);

  if (child.signalCode === "SIGTERM") {
    return unknown("timeout", `${programName} did not end in ${timeoutMs} ms.`);
  }
  return success({ exitCode, stdout, stderr });
}
