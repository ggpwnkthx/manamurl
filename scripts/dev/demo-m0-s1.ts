import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type ManamurlDirectories,
  makeDirectories,
  resolveDirectories,
} from "../../src/controller/installation/directories";
import { checkSource } from "../check-rules";

const root = join(import.meta.dir, "..", "..");

type CommandResult = {
  readonly exitCode: number;
  readonly output: string;
};

function runCommand(command: string[]): CommandResult {
  const result = Bun.spawnSync(command, {
    cwd: root,
    stdout: "pipe",
    stderr: "pipe",
  });
  const output = `${result.stdout.toString()}${result.stderr.toString()}`.trim();
  return { exitCode: result.exitCode ?? -1, output };
}

function modeText(path: string): string {
  return (statSync(path).mode & 0o777).toString(8).padStart(3, "0");
}

function directoryText(dirs: ManamurlDirectories): string {
  return [
    `config=${dirs.config} (${modeText(dirs.config)})`,
    `state=${dirs.state} (${modeText(dirs.state)})`,
    `data=${dirs.data} (${modeText(dirs.data)})`,
    `controlSockets=${dirs.controlSockets} (${modeText(dirs.controlSockets)})`,
  ].join(", ");
}

async function runStep3(): Promise<string | undefined> {
  const temporaryRoot = mkdtempSync(join(tmpdir(), "manamurl-demo-m0-s1-"));
  try {
    const home = join(temporaryRoot, "home");
    const dirs = resolveDirectories(
      { MANAMURL_HOME: home, XDG_RUNTIME_DIR: join(temporaryRoot, "run") },
      temporaryRoot,
      join(temporaryRoot, "tmp"),
      process.getuid?.() ?? 0,
    );
    const made = await makeDirectories(dirs);
    if (made.kind !== "success") {
      return undefined;
    }
    return directoryText(made.value);
  } finally {
    rmSync(temporaryRoot, { recursive: true, force: true });
  }
}

function fail(step: number, message: string): number {
  console.error(`STEP ${step} FAILED: ${message}`);
  return 1;
}

async function main(): Promise<number> {
  const step1 = runCommand(["bun", "run", "check"]);
  if (step1.exitCode !== 0) {
    return fail(1, step1.output);
  }
  console.log("STEP 1 OK: bun run check");

  const step2 = runCommand([join(root, "dist", "manamurl"), "--version"]);
  if (step2.exitCode !== 0) {
    return fail(2, step2.output);
  }
  console.log(`STEP 2 OK: ${step2.output}`);

  const step3 = await runStep3();
  if (step3 === undefined) {
    return fail(3, "could not make the Manamurl directories");
  }
  console.log(`STEP 3 OK: ${step3}`);

  const [finding] = checkSource("src/controller/x.ts", "try { f() } catch {}");
  if (finding === undefined) {
    return fail(4, "checkSource found no finding");
  }
  console.log(`STEP 4 OK: ${finding.path}:${finding.line} ${finding.rule} ${finding.message}`);

  const step5 = runCommand(["bun", "run", "trace", "M0-S1"]);
  if (step5.exitCode !== 0) {
    return fail(5, step5.output);
  }
  console.log("STEP 5 OK: bun run trace M0-S1");

  console.log("M0-S1 DEMO PASSED");
  return 0;
}

process.exit(await main());
