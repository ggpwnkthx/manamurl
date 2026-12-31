import { systemClock } from "../shared/clock";
import { systemIdSource } from "../shared/id-source";
import { failure } from "../shared/outcome";
import { PRODUCT_VERSION } from "../shared/version";
import { type CliContext, runCommand } from "./command";
import { waitForOutput } from "./wait-output";

const arguments_ = process.argv.slice(2);
let exitCode = 0;

if (arguments_.length === 1 && (arguments_[0] === "--version" || arguments_[0] === "-v")) {
  process.stdout.write(`${PRODUCT_VERSION}\n`);
} else {
  const context: CliContext = {
    env: process.env,
    stdin: process.stdin,
    stdout: process.stdout,
    stderr: process.stderr,
    cwd: process.cwd(),
    clock: systemClock,
    ids: systemIdSource,
    connect: async () => failure("server-not-started", "The server is not there."),
  };
  exitCode = await runCommand(arguments_, context);
}

await waitForOutput(process.stdout, process.stderr);
process.exit(exitCode);
