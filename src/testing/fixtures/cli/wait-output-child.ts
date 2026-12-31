import { waitForOutput } from "../../../cli/wait-output";

const mode = process.argv[2] ?? "large";

if (mode === "epipe") {
  process.stdout.write("line\n".repeat(100000));
} else {
  process.stdout.write(`${"x".repeat(1024 * 1024)}\n`);
  process.stderr.write(`${"y".repeat(1024 * 1024)}\n`);
}

await waitForOutput(process.stdout, process.stderr);
process.exit(0);
