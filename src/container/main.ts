import { runSupervisorProgram } from "../supervisor/main";

export const SUPERVISOR_WORDS: readonly string[] = ["connect", "gate", "gate-check", "supervisor"];

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const first = argv[0];
  if (first !== undefined && SUPERVISOR_WORDS.includes(first)) {
    process.exit(await runSupervisorProgram(argv, process.env));
  }
  process.stderr.write("manamurl: unknown command\n");
  process.exit(2);
}
